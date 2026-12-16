import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { byteRangeResponse } from "@server/http/byte-range";
import { GET as getWorkspaceFile } from "@server/controllers/http/portal/content/versionId";
const lessonAttachment = vi.hoisted(() => vi.fn());
const jobFile = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { attachment: lessonAttachment } }));
vi.mock("@server/services/nicejobs/applications", () => ({ applicationService: { jobResourceFile: jobFile } }));
const mocks = vi.hoisted(()=>({session:vi.fn(),portalSession:vi.fn(),portal:vi.fn(),headers:vi.fn(),budget:vi.fn(),preflight:vi.fn(),upload:vi.fn(),authorizeDownload:vi.fn(),storage:{configured:true,serve:vi.fn()}}));
vi.mock("next/headers",()=>({headers:mocks.headers}));
vi.mock("@server/services/auth/session",()=>({getSession:mocks.session}));
vi.mock("@server/services/portals/session",()=>({getWorkspacePortalSession:mocks.portalSession}));
vi.mock("@server/services/portals/request",()=>({requestPortal:mocks.portal}));
vi.mock("@server/services/security/rate-limit",()=>({consumeSecurityBudget:mocks.budget,securityKey:(type:string,id:string)=>type+":"+id,RateLimitError:class extends Error{}}));
vi.mock("@server/services/nicejobs/content-files",()=>({contentFiles:{preflight:mocks.preflight,upload:mocks.upload,authorizeDownload:mocks.authorizeDownload,storage:mocks.storage}}));
import { uploadContent,downloadContent } from "@server/services/nicejobs/content-handler";
import { MAX_CONTENT_BYTES } from "@server/services/nicejobs/content-limits";
import { validateContentFile } from "@server/services/nicejobs/content-validation";
import { AccessError } from "@server/services/authorization/engine";
const url="http://localhost:3010/api/nicejobs/content/upload";
beforeEach(()=>{
  vi.clearAllMocks();vi.stubEnv("APP_ORIGIN","http://localhost:3010");
  mocks.headers.mockResolvedValue(new Headers({host:"localhost:3010",origin:"http://localhost:3010"}));
  mocks.session.mockResolvedValue({userId:"real-session-user"});mocks.portalSession.mockResolvedValue({userId:"portal-user"});mocks.portal.mockResolvedValue({site:{id:"jobs"}});mocks.preflight.mockResolvedValue(undefined);
  mocks.upload.mockResolvedValue({id:"private-file",filename:"lesson.png",mime:"image/png",mediaType:"IMAGE",bytes:4,uploaderUserId:"secret-actor",digest:"private-digest"});
  mocks.authorizeDownload.mockResolvedValue({filename:"lesson.png",mime:"image/png",mediaType:"IMAGE"});
  mocks.storage.configured = true;
  mocks.storage.serve.mockImplementation((_file,headers,range)=>byteRangeResponse(new Uint8Array([1,2,3,4]),headers,range));
});
afterEach(()=>vi.unstubAllEnvs());
const request=()=>new Request(url,{method:"POST",body:new Uint8Array([1,2,3,4]),headers:{"Content-Type":"image/png","x-file-name":"lesson.png","x-organization-id":"division","x-upload-key":crypto.randomUUID(),"x-user-id":"forged-user"}});
describe("Private content HTTP boundaries",()=>{
  it("authorizes a standalone lesson file against the participant on the corporate workspace route", async () => {
    lessonAttachment.mockResolvedValue({ filename: "guide.pdf", mime: "application/pdf", mediaType: "PDF" });
    const response = await getWorkspaceFile(new Request("http://localhost:3010/api/nicejobs/content/guide?advisorLesson=lesson&management=true"),
      { params: Promise.resolve({ site: "jobs", versionId: "guide" }) });
    expect(response.status).toBe(200);
    expect(lessonAttachment).toHaveBeenCalledWith("real-session-user", "lesson", "guide", false);
  });
  it("streams audio ranges from Job materials using the participant’s accepted application", async () => {
    jobFile.mockResolvedValue({ filename: "intro.mp3", mime: "audio/mpeg", mediaType: "AUDIO" });
    const response = await getWorkspaceFile(new Request("http://localhost:3010/sites/jobs/content/intro?jobApplication=accepted&preview=true",
      { headers: { Range: "bytes=1-2" } }), { params: Promise.resolve({ site: "jobs", versionId: "intro" }) });
    expect(jobFile).toHaveBeenCalledWith("portal-user", "accepted", "intro");
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(response.headers.get("Content-Disposition")).toContain("inline");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([2, 3]));
  });
  it("reports temporarily unavailable for authorized uploads and downloads when R2 is unconfigured", async () => {
    mocks.storage.configured = false;
    const incoming = request();
    const upload = await uploadContent(incoming, false);
    const download = await downloadContent(new Request(url), "version", false);
    for (const response of [upload, download]) {
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({error:"Private files are temporarily unavailable. Please try again later."});
    }
    expect(incoming.bodyUsed).toBe(false);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.storage.serve).not.toHaveBeenCalled();
  });
  it("accepts a 250 MB PDF and validates the complete body", async () => {
    const part = Buffer.alloc(1024 ** 2);
    let parts = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(controller) {
      parts++;
      if (parts === 1 || parts === 250) {
        const edge = Buffer.from(part);
        if (parts === 1) edge.write("%PDF-1.7\n");
        else edge.write("%%EOF", edge.length - 5);
        controller.enqueue(edge);
      } else {
        controller.enqueue(part);
      }
      if (parts === 250) controller.close();
    } });
    const headers = { "content-length": String(250 * 1024 ** 2), "content-type": "application/pdf", "x-file-name": "brief.pdf", "x-organization-id": "division" };
    const init: RequestInit & { duplex: "half" } = { method: "POST", headers, body: stream, duplex: "half" };
    mocks.upload.mockImplementationOnce(async (_actor, input, bytes) => ({
      id: "sample-pdf", ...await validateContentFile(input.filename, input.mime, bytes),
    }));
    const response = await uploadContent(new Request(url, init), false);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ bytes: 250 * 1024 ** 2, mediaType: "PDF" });
  });
  it("rejects an oversized file with or without an advertised length", async () => {
    const declared = request();
    declared.headers.set("content-length", String(MAX_CONTENT_BYTES + 1));
    expect((await uploadContent(declared, false)).status).toBe(400);
    const part = new Uint8Array(1024 ** 2);
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      for (let bytes = 0; bytes < MAX_CONTENT_BYTES; bytes += part.length) controller.enqueue(part);
      controller.enqueue(new Uint8Array(1));
      controller.close();
    } });
    const init: RequestInit & { duplex: "half" } = { method: "POST", headers: request().headers, body: stream, duplex: "half" };
    const response = await uploadContent(new Request(url, init), false);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Choose a file up to 250 MB." });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("rejects an incomplete upload before storing its buffer", async () => {
    const incomplete = request();
    incomplete.headers.set("content-length", "5");
    expect((await uploadContent(incomplete, false)).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("retains PDF validation across chunk boundaries", async () => {
    const pdf = Buffer.alloc(1024 ** 2 + 32, 32);
    pdf.write("%PDF-1.7\n");
    pdf.write("/EmbeddedFile ", 1024 ** 2 - 5);
    pdf.write("%%EOF", pdf.length - 7);
    await expect(validateContentFile("brief.pdf", "application/pdf", pdf)).rejects.toThrow("complete PDF");
    pdf.write("/EmbeddedFileName ", 1024 ** 2 - 5);
    await expect(validateContentFile("brief.pdf", "application/pdf", pdf)).resolves.toMatchObject({ mediaType: "PDF" });
  });
  it("uses session identity, checks permission before consuming bytes and returns only public upload metadata",async()=>{
    const response=await uploadContent(request(),false);expect(response.status).toBe(200);
    expect(mocks.preflight).toHaveBeenCalledWith("real-session-user","division");expect(mocks.upload.mock.calls[0][0]).toBe("real-session-user");
    const body=await response.text();expect(body).not.toContain("private-digest");expect(body).not.toContain("secret-actor");expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects anonymous, unauthorized and cross-origin requests without a file effect",async()=>{
    mocks.session.mockResolvedValue(null);expect((await uploadContent(request(),false)).status).toBe(401);expect(mocks.upload).not.toHaveBeenCalled();
    mocks.session.mockResolvedValue({userId:"real-session-user"});mocks.preflight.mockRejectedValue(new AccessError("Denied"));expect((await uploadContent(request(),false)).status).toBe(403);expect(mocks.upload).not.toHaveBeenCalled();
    mocks.headers.mockResolvedValue(new Headers({host:"localhost:3010",origin:"https://attacker.invalid"}));expect((await uploadContent(request(),false)).status).not.toBe(200);expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("keeps portal and corporate sessions separate and rejects corporate paths on a portal host",async()=>{
    await uploadContent(request(),true);expect(mocks.upload.mock.calls[0][0]).toBe("portal-user");expect(mocks.session).not.toHaveBeenCalled();expect(mocks.portal).toHaveBeenCalledWith("jobs",true);
    mocks.headers.mockResolvedValue(new Headers({host:"nicejobs.online",origin:"https://nicejobs.online"}));expect((await uploadContent(request(),false)).status).toBe(403);
  });
  it("serves authenticated byte ranges with private security headers and rejects malformed ranges",async()=>{
    const response=await downloadContent(new Request("http://localhost:3010/api/nicejobs/content/version?preview=true",{headers:{range:"bytes=1-2"}}),"version",false);
    expect(response.status).toBe(206);expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([2,3]));expect(response.headers.get("content-range")).toBe("bytes 1-2/4");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");expect(response.headers.get("cache-control")).toBe("private, no-store");expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect((await downloadContent(new Request(url,{headers:{range:"bytes=1-2,3-4"}}),"version",false)).status).toBe(416);
  });
  it("does not inline PDFs or leak storage errors, and carries only a server-verified training reference",async()=>{
    mocks.authorizeDownload.mockResolvedValue({filename:"policy.pdf",mime:"application/pdf",mediaType:"PDF"});
    const response=await downloadContent(new Request(url+"?preview=true&applicationReference=reference"),"version",false);
    expect(response.headers.get("content-disposition")).toContain("attachment");expect(mocks.authorizeDownload).toHaveBeenCalledWith("real-session-user","version",false,"reference");
    mocks.storage.serve.mockRejectedValue(new Error("SECRET-STORAGE-PATH"));const failure=await downloadContent(new Request(url),"version",false);expect(failure.status).toBe(503);expect(await failure.text()).not.toContain("SECRET");
  });
});

it.each([
  ["bytes=-2", "bytes 2-3/4", [3, 4]],
  ["bytes=1-10", "bytes 1-3/4", [2, 3, 4]],
  ["bytes=2-", "bytes 2-3/4", [3, 4]],
  ["bytes=-20", "bytes 0-3/4", [1, 2, 3, 4]]
] as const)("serves the requested portion for %s", async (range, expectedRange, expectedBytes) => {
  const response = await downloadContent(new Request(url, { headers: { range } }), "version", false);
  expect(response.status).toBe(206);
  expect(response.headers.get("content-range")).toBe(expectedRange);
  expect(response.headers.get("content-length")).toBe(String(expectedBytes.length));
  expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(expectedBytes);
});

it.each(["bytes=-0", "bytes=4-", "bytes=3-2", "bytes=-"])("rejects an unsatisfiable or empty range %s", async range => {
  const response = await downloadContent(new Request(url, { headers: { range } }), "version", false);
  expect(response.status).toBe(416);
  expect(response.headers.get("content-range")).toBe("bytes */4");
  expect(response.headers.get("content-length")).toBe("0");
});
