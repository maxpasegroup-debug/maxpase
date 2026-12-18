import { readFile } from "node:fs/promises";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { byteRangeResponse } from "@server/http/byte-range";
import { GET as getWorkspaceFile } from "@server/controllers/http/portal/content/versionId";
const lessonAttachment = vi.hoisted(() => vi.fn());
const jobFile = vi.hoisted(() => vi.fn());
const workspace = vi.hoisted(() => vi.fn());
const practiceAttachment = vi.hoisted(() => vi.fn());
const renderPage = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/practice-preview", () => ({ practicePreview: renderPage }));
const submitFile = vi.hoisted(() => vi.fn());
const submitFiles = vi.hoisted(() => vi.fn());
const stageFile = vi.hoisted(() => vi.fn());
const completeUpload = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { attachment: lessonAttachment, practiceAttachment, submitFile, submitFiles, stageFile, completeUpload } }));
vi.mock("@server/services/nicejobs/applications", () => ({ applicationService: { jobResourceFile: jobFile } }));
const mocks = vi.hoisted(()=>({session:vi.fn(),portalSession:vi.fn(),portal:vi.fn(),headers:vi.fn(),budget:vi.fn(),preflight:vi.fn(),upload:vi.fn(),authorizeDownload:vi.fn(),storage:{configured:true,serve:vi.fn()}}));
vi.mock("next/headers",()=>({headers:mocks.headers}));
vi.mock("@server/services/auth/session",()=>({getSession:mocks.session}));
vi.mock("@server/services/portals/session",()=>({getWorkspacePortalSession:mocks.portalSession,requestJobsWorkspace:workspace}));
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
  workspace.mockResolvedValue("participant");
  mocks.storage.configured = true;
  mocks.storage.serve.mockImplementation((_file,headers,range)=>byteRangeResponse(new Uint8Array([1,2,3,4]),headers,range));
});
afterEach(()=>vi.unstubAllEnvs());
const request=()=>new Request(url,{method:"POST",body:new Uint8Array([1,2,3,4]),headers:{"Content-Type":"image/png","x-file-name":"lesson.png","x-organization-id":"division","x-upload-key":crypto.randomUUID(),"x-user-id":"forged-user"}});
describe("Private content HTTP boundaries",()=>{
  it("sends participant uploads to the specific task without granting content library permissions", async () => {
    const incoming = () => new Request("http://localhost:3010/sites/jobs/content/upload", { method: "POST", body: new Uint8Array([1, 2, 3]), headers: {
      "x-practice-lesson": "lesson", "x-practice-task": "task", "x-practice-attempt": "2", "x-practice-revision": "revision",
      "content-type": "audio/mpeg", "x-file-name": "answer.mp3", "x-upload-key": "retry",
    } });
    submitFile.mockImplementation(async (actor, input, read) => {
      expect(actor).toBe("portal-user");
      expect(input).toEqual({ lessonId: "lesson", taskId: "task", attempt: 2, practiceRevision: "revision",
        mime: "audio/mpeg", filename: "answer.mp3", uploadKey: "retry" });
      expect([...await read()]).toEqual([1, 2, 3]);
      return { id: "answer", bytes: 3, filename: input.filename, mime: input.mime, mediaType: "AUDIO", digest: "private" };
    });
    const response = await uploadContent(incoming(), true);
    expect(response.status).toBe(200);
    expect((await response.json()).digest).toBeUndefined();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.preflight).not.toHaveBeenCalled();
    workspace.mockResolvedValue("admin");
    expect((await uploadContent(incoming(), true)).status).toBe(403);
    expect(submitFile).toHaveBeenCalledTimes(1);
  });
  it("accepts individual practice files and submits an ordered list separately under the authenticated account", async () => {
    const incoming = (mode: string, body: BodyInit) => new Request(url, { method: "POST", body, headers: {
      "x-practice-upload": mode, "x-practice-lesson": "lesson", "x-practice-task": "task", "x-practice-attempt": "2",
      "x-practice-revision": "revision", "x-upload-key": "key", "x-file-name": "notes.pdf",
      "content-type": mode === "file" ? "application/pdf" : "application/json",
    } });
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const target = { lessonId: "lesson", taskId: "task", attempt: 2, practiceRevision: "revision", uploadKey: "key" };
    stageFile.mockImplementation(async (actor, input, read) => {
      expect(actor).toBe("portal-user");
      expect(input).toEqual({ ...target, mime: "application/pdf", filename: "notes.pdf" });
      expect([...await read()]).toEqual([1, 2]);
      return { id: ids[0], digest: "private" };
    });
    const staged = await uploadContent(incoming("file", new Uint8Array([1, 2])), true);
    expect(await staged.json()).toEqual({ id: ids[0] });
    expect(completeUpload).not.toHaveBeenCalled();
    const tooLarge = incoming("file", new Uint8Array([1, 2]));
    tooLarge.headers.set("content-length", String(MAX_CONTENT_BYTES + 1));
    expect((await uploadContent(tooLarge, true)).status).toBe(400);
    expect(tooLarge.bodyUsed).toBe(false);
    completeUpload.mockResolvedValueOnce({ id: "saved", digest: "private" });
    const final = await uploadContent(incoming("submit", JSON.stringify({ fileIds: ids, response: "Both documents", taskId: "forged" })), true);
    expect(completeUpload).toHaveBeenCalledWith("portal-user", { ...target, fileIds: ids, response: "Both documents" });
    expect(await final.json()).toEqual({ id: "saved" });
    expect(submitFiles).not.toHaveBeenCalled();
    expect((await uploadContent(incoming("submit", "invalid"), true)).status).toBe(400);
    workspace.mockResolvedValue("admin");
    expect((await uploadContent(incoming("file", new Uint8Array([1, 2])), true)).status).toBe(403);
    expect(completeUpload).toHaveBeenCalledTimes(1);
  });
  it("does not apply a company file-count threshold to the submission manifest", async () => {
    const fileIds = Array.from({ length: 10001 }, () => crypto.randomUUID());
    completeUpload.mockResolvedValueOnce({ id: "review" });
    const response = await uploadContent(new Request(url, { method: "POST", body: JSON.stringify({ fileIds, response: "" }),
      headers: { "x-practice-upload": "submit", "content-type": "application/json", "x-practice-lesson": "lesson",
        "x-practice-task": "task", "x-practice-attempt": "1", "x-practice-revision": "revision", "x-upload-key": "retry" },
    }), true);
    expect(response.status).toBe(200);
    expect(completeUpload.mock.calls[0][1].fileIds).toEqual(fileIds);
  });
  it("sends text and multiple files to one practice attempt and rejects incomplete form data", async () => {
    const incoming = (body: FormData) => new Request("http://localhost:3010/sites/jobs/content/upload", { method: "POST", body,
      headers: { "x-practice-lesson": "lesson", "x-practice-task": "task", "x-practice-attempt": "3",
        "x-practice-revision": "version", "x-upload-key": "retry" } });
    const form = new FormData();
    form.append("response", "See both examples.");
    form.append("file", new Blob([new Uint8Array([1, 2])], { type: "audio/mpeg" }), "clip.mp3");
    form.append("file", new Blob([new Uint8Array([3])], { type: "image/png" }), "slide.png");
    submitFiles.mockImplementation(async (actor, target, read) => {
      expect(actor).toBe("portal-user");
      expect(target).toEqual({ lessonId: "lesson", taskId: "task", attempt: 3, practiceRevision: "version", uploadKey: "retry" });
      expect(await read()).toEqual({ response: "See both examples.", files: [
        { filename: "clip.mp3", mime: "audio/mpeg", bytes: new Uint8Array([1, 2]) },
        { filename: "slide.png", mime: "image/png", bytes: new Uint8Array([3]) },
      ] });
      return { id: "attempt", files: [{ digest: "private" }] };
    });
    const response = await uploadContent(incoming(form), true);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "attempt" });
    expect(submitFile).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
    form.append("response", "Unexpected second text part");
    expect((await uploadContent(incoming(form), true)).status).toBe(400);
    expect((await uploadContent(incoming(new FormData()), true)).status).toBe(400);
    workspace.mockResolvedValue("admin");
    const blocked = incoming(form);
    expect((await uploadContent(blocked, true)).status).toBe(403);
    expect(blocked.bodyUsed).toBe(false);
  });
  it("passes through more than four files of a single format without merging names or reordering", async () => {
    const body = new FormData();
    const indexes = [4, 2, 3, 5, 1, 6];
    for (const index of indexes) body.append("file", new Blob([new Uint8Array([index])], { type: "image/png" }), "page.png");
    const request = new Request(url, { method: "POST", body, headers: {
      "x-practice-lesson": "lesson", "x-practice-task": "task", "x-practice-attempt": "1",
      "x-practice-revision": "revision", "x-upload-key": "upload",
    } });
    submitFiles.mockImplementationOnce(async (_actor, _target, read) => {
      expect(await read()).toEqual({ response: "", files: indexes.map(i => ({
        filename: "page.png", mime: "image/png", bytes: new Uint8Array([i]),
      })) });
      return { id: "one-attempt" };
    });
    expect(await (await uploadContent(request, true)).json()).toEqual({ id: "one-attempt" });
    expect(submitFiles).toHaveBeenCalledTimes(1);
  });
  it("uses the authenticated workspace for a private response preview and enforces its review permission", async () => {
    const id = "8775e0aa-0f4d-41af-9b5b-81df2644a31d", attempt = "abc30739-b36c-4f3f-85a4-074a553b3160";
    const preview = () => downloadContent(new Request("http://localhost:3010/sites/jobs/content/" + id +
      "?practiceAttempt=" + attempt + "&preview=true&management=true", { headers: { range: "bytes=0-1" } }), id, true);
    practiceAttachment.mockResolvedValue({ filename: "answer.mp4", mime: "video/mp4", mediaType: "VIDEO" });
    const response = await preview();
    expect(response.status).toBe(206);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(practiceAttachment).toHaveBeenCalledWith("portal-user", attempt, id, false);
    workspace.mockResolvedValue("admin");
    practiceAttachment.mockRejectedValueOnce(new AccessError("No access"));
    expect((await preview()).status).toBe(403);
    expect(practiceAttachment).toHaveBeenCalledWith("portal-user", attempt, id, true);
    expect(mocks.storage.serve).toHaveBeenCalledTimes(1);
  });
  it("only renders document pages for the authorized admin and the exact attempt and file", async () => {
    const id = crypto.randomUUID(), attempt = crypto.randomUUID();
    const path = "http://localhost:3010/sites/jobs/admin/content/" + id + "?practiceAttempt=" + attempt;
    const preview = (page: string) => downloadContent(new Request(path + "&management=true&previewPage=" + page), id, true);
    const file = { id, filename: "plan.docx", mediaType: "DOCUMENT", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    practiceAttachment.mockResolvedValue(file);
    expect((await preview("1")).status).toBe(403);
    expect(practiceAttachment).not.toHaveBeenCalled();
    workspace.mockResolvedValue("admin");
    practiceAttachment.mockRejectedValueOnce(new AccessError("Wrong division"));
    expect((await preview("1")).status).toBe(403);
    expect((await preview("0")).status).toBe(400);
    expect((await preview("1.5")).status).toBe(400);
    expect((await downloadContent(new Request(url + "?previewPage=1"), id, true)).status).toBe(403);
    expect(renderPage).not.toHaveBeenCalled();
    renderPage.mockResolvedValueOnce(new Response("image", { headers: { "X-Preview-Pages": "3" } }));
    const page = await preview("2");
    expect(page.headers.get("X-Preview-Pages")).toBe("3");
    expect(practiceAttachment).toHaveBeenLastCalledWith("portal-user", attempt, id, true);
    expect(renderPage).toHaveBeenCalledWith(file, mocks.storage, 2, expect.any(AbortSignal));
    expect(mocks.storage.serve).not.toHaveBeenCalled();
    renderPage.mockRejectedValueOnce(new Error("private converter diagnostic"));
    const failed = await preview("1");
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain("diagnostic");
    const original = await downloadContent(new Request(path), id, true);
    expect(original.headers.get("content-disposition")).toContain("attachment;");
    expect(original.headers.get("content-type")).toBe(file.mime);
    expect(mocks.storage.serve).toHaveBeenCalledTimes(1);
  });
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
  const officeFile = (name: string) => readFile(new URL("./fixtures/practice-documents/" + name, import.meta.url));
  it.each([
    ["reflection.doc", "application/msword"],
    ["reflection.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["leads.xls", "application/vnd.ms-excel"],
    ["leads.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["introduction.ppt", "application/vnd.ms-powerpoint"],
    ["introduction.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ])("checks the contents of %s for practice and serves it only as a private download", async (name, mime) => {
    const bytes = await officeFile(name);
    const filename = name.toUpperCase();
    const file = await validateContentFile(filename, mime, bytes, "practice");
    expect(file).toEqual({ filename, bytes: bytes.length, mime, mediaType: "DOCUMENT" });
    await expect(validateContentFile(filename, "", bytes, "practice")).resolves.toEqual(file);
    await expect(validateContentFile(filename, "image/jpeg", bytes, "practice")).rejects.toThrow(/declared/);
    await expect(validateContentFile(filename, mime, bytes)).rejects.toThrow(/extension/);
    const attempt = crypto.randomUUID(), id = crypto.randomUUID();
    practiceAttachment.mockResolvedValueOnce(file);
    const response = await downloadContent(new Request(url + "?practiceAttempt=" + attempt + "&preview=true"), id, true);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(mime);
    expect(response.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''" + filename);
    expect(response.headers.get("cache-control")).toContain("private");
  });

  it("rejects renamed, malformed and unsupported Office files", async () => {
    const doc = await officeFile("reflection.doc");
    const slides = await officeFile("introduction.pptx");
    for (const [name, payload] of [
      ["fake.xlsx", slides], ["fake.xls", doc], ["fake.pptx", Buffer.from("PK\x03\x04not a presentation")],
      ["truncated.pptx", slides.subarray(0, slides.length - 20)], ["slides.pptm", slides],
    ] as const) await expect(validateContentFile(name, "", payload, "practice")).rejects.toThrow();
    const invalidDirectory = Buffer.from(doc);
    invalidDirectory.writeUInt32LE(0xfffffffc, 48);
    await expect(validateContentFile("broken.doc", "", invalidDirectory, "practice")).rejects.toThrow(/complete/);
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
