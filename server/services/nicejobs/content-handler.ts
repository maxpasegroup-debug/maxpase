import { headers } from "@server/http/context";
import { getSession } from "@server/services/auth/session";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { requestPortal } from "@server/services/portals/request";
import { siteByHost } from "@server/services/portals/sites";
import { validateActionOrigin } from "@server/services/security/origin";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { z } from "zod";
import { contentFiles } from "./content-files";
import { CONTENT_UPLOAD_HINT, CONTENT_UPLOAD_TIMEOUT_MS, MAX_CONTENT_BYTES } from "./content-limits";
import { NiceJobsError } from "./input";
import { ContentStorageUnavailable } from "./r2-storage";
let uploadsInFlight = 0;

async function actor(portal: boolean, mutation = false) {
  if (portal) { const { site } = await requestPortal("jobs", mutation); return (await getWorkspacePortalSession(site))?.userId; }
  const h = await headers();
  if (siteByHost(h.get("host"))) throw new AccessError("Content unavailable");
  if (mutation) { try { validateActionOrigin(h.get("origin"), h.get("host"), process.env.APP_ORIGIN); } catch { throw new AccessError("Invalid request origin"); } }
  return (await getSession())?.userId;
}
function failure(error: unknown) {
  const status = error instanceof RateLimitError ? 429 : error instanceof AccessError ? 403 : error instanceof NiceJobsError || error instanceof z.ZodError || error instanceof URIError ? 400 : 503;
  return Response.json({ error: status === 400 ? error instanceof NiceJobsError ? error.message : "Invalid upload request" : status === 403 ? "Content unavailable for this account" : status === 429 ? "Too many requests. Try again later." : "Private files are temporarily unavailable. Please try again later." }, { status, headers: { "Cache-Control": "no-store" } });
}
async function readUpload(request: Request) {
  const header = request.headers.get("content-length");
  const declared = header === null ? null : Number(header);
  if (!request.body || (declared !== null && (!Number.isSafeInteger(declared) || declared < 0 || declared > MAX_CONTENT_BYTES))) {
    throw new NiceJobsError(CONTENT_UPLOAD_HINT);
  }
  const reader = request.body.getReader();
  const buffer = declared === null ? null : Buffer.allocUnsafe(declared);
  const chunks: Uint8Array[] = [];
  let length = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NiceJobsError("Upload timed out. Retry the same file.")), CONTENT_UPLOAD_TIMEOUT_MS);
  });
  try {
    for (;;) {
      const { value, done } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      const nextLength = length + value.byteLength;
      if (nextLength > MAX_CONTENT_BYTES) throw new NiceJobsError(CONTENT_UPLOAD_HINT);
      if (buffer) {
        if (nextLength > buffer.length) throw new NiceJobsError("File size differs from the advertised upload size.");
        buffer.set(value, length);
      } else {
        chunks.push(value);
      }
      length = nextLength;
    }
    if (buffer && length !== buffer.length) throw new NiceJobsError("Incomplete upload. Retry the same file.");
    return buffer ?? Buffer.concat(chunks, length);
  } finally {
    clearTimeout(timer);
    await reader.cancel();
    reader.releaseLock();
  }
}
export async function uploadContent(request: Request, portal: boolean) {
  let claimed = false;
  try {
    const userId = await actor(portal, true);
    if (!userId) return Response.json({ error: "Sign in required" }, { status: 401, headers: { "Cache-Control":"no-store" } });
    await consumeSecurityBudget(securityKey("content-upload", userId), 10, 300);
    const organizationId = z.string().min(1).max(120).parse(request.headers.get("x-organization-id"));
    const jobHeader = request.headers.get("x-posting-role");
    const postingRoleId = jobHeader === null ? undefined : z.uuid().parse(jobHeader);
    if (postingRoleId) {
      if (!portal || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel");
      await contentFiles.preflight(userId, organizationId, postingRoleId);
    } else await contentFiles.preflight(userId, organizationId);
    if (!contentFiles.storage.configured) throw new ContentStorageUnavailable();
    if (uploadsInFlight >= 2) throw new RateLimitError();
    uploadsInFlight++; claimed = true;
    const bytes = await readUpload(request);
    const file = await contentFiles.upload(userId, { organizationId, ...(postingRoleId && { postingRoleId }), idempotencyKey: request.headers.get("x-upload-key"), filename: decodeURIComponent(request.headers.get("x-file-name") ?? ""), mime: request.headers.get("content-type") ?? "" }, bytes);
    return Response.json({ id: file.id, filename: file.filename, mime: file.mime, mediaType: file.mediaType, bytes: file.bytes }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); } finally { if (claimed) uploadsInFlight--; }
}
export async function downloadContent(request: Request, versionId: string, portal: boolean) {
  try {
    const userId = await actor(portal);
    if (!userId) return new Response("Sign in required", { status: 401, headers: { "Cache-Control": "no-store" } });
    await consumeSecurityBudget(securityKey("content-download", userId), 60, 60);
    z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/).parse(versionId);
    const url = new URL(request.url), management = url.searchParams.get("management") === "true";
    const reference = url.searchParams.get("applicationReference") ?? undefined;
    const lessonId = url.searchParams.get("advisorLesson");
    const jobApplication = url.searchParams.get("jobApplication"), jobVersion = url.searchParams.get("jobVersion");
    let file;
    if (jobApplication !== null) {
      file = await (await import("./applications")).applicationService.jobResourceFile(userId, jobApplication, versionId);
    } else if (jobVersion !== null) {
      if (!portal || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel");
      file = await (await import("./service")).niceJobsService.postingFile(userId, z.string().min(1).max(200).parse(jobVersion),
        z.uuid().parse(url.searchParams.get("role")), z.uuid().parse(versionId));
    } else file = portal && lessonId
      ? await (await import("./advisor-training")).advisorTraining.attachment(userId, lessonId, versionId, await requestJobsWorkspace() === "admin")
      : await contentFiles.authorizeDownload(userId, versionId, management, reference);
    if (!contentFiles.storage.configured) throw new ContentStorageUnavailable();
    const preview = url.searchParams.get("preview") === "true" && file.mediaType !== "PDF";
    const filename = encodeURIComponent(file.filename).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
    const responseHeaders = new Headers({ "Content-Type": file.mime, "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'", "Cross-Origin-Resource-Policy": "same-origin" });
    return await contentFiles.storage.serve(file, responseHeaders, request.headers.get("range"));
  } catch (error) { return failure(error); }
}
