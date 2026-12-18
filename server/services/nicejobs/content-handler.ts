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
async function readUpload(request: Request, limit = MAX_CONTENT_BYTES) {
  const header = request.headers.get("content-length");
  const declared = header === null ? null : Number(header);
  if (!request.body || (declared !== null && (!Number.isSafeInteger(declared) || declared < 0 || declared > limit))) {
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
      if (nextLength > limit) throw new NiceJobsError(CONTENT_UPLOAD_HINT);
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
async function readPracticeUpload(request: Request) {
  // Legacy multipart clients need room for form headers. Current clients send each file separately.
  const bytes = await readUpload(request, MAX_CONTENT_BYTES + 1024 ** 2);
  let body: FormData;
  try {
    body = await new Response(bytes, { headers: { "content-type": request.headers.get("content-type")! } }).formData();
  } catch { throw new NiceJobsError("Could not read the attachments. Please retry your submission."); }
  const answers = body.getAll("response");
  const parts = body.getAll("file");
  if (answers.length > 1 || (answers.length && typeof answers[0] !== "string") ||
      [...body.keys()].some(key => key !== "response" && key !== "file") || !parts.length) {
    throw new NiceJobsError("Choose one or more files to upload.");
  }
  const files = [];
  for (const part of parts) {
    if (typeof part === "string") throw new NiceJobsError("Choose a file to upload.");
    files.push({ filename: part.name, mime: part.type, bytes: new Uint8Array(await part.arrayBuffer()) });
  }
  return { response: String(answers[0] ?? ""), files };
}
export async function uploadContent(request: Request, portal: boolean) {
  let claimed = false;
  try {
    const userId = await actor(portal, true);
    if (!userId) return Response.json({ error: "Sign in required" }, { status: 401, headers: { "Cache-Control":"no-store" } });
    const practiceLesson = request.headers.get("x-practice-lesson");
    const practiceUpload = request.headers.get("x-practice-upload");
    if (practiceUpload !== null && (practiceLesson === null || !["file", "submit"].includes(practiceUpload))) {
      throw new NiceJobsError("Invalid practice upload.");
    }
    // The review is still rate-limited once per submission. Allow its attachments to arrive separately.
    if (practiceUpload === "file") await consumeSecurityBudget(securityKey("practice-file", userId), 300, 60);
    else await consumeSecurityBudget(securityKey("content-upload", userId), 10, 300);
    const organizationId = practiceLesson === null ? z.string().min(1).max(120).parse(request.headers.get("x-organization-id")) : undefined;
    const jobHeader = request.headers.get("x-posting-role");
    const postingRoleId = jobHeader === null ? undefined : z.uuid().parse(jobHeader);
    if (practiceLesson !== null) {
      if (postingRoleId || !portal || await requestJobsWorkspace() !== "participant") throw new AccessError("Open your practice task.");
    } else if (postingRoleId) {
      if (!portal || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel");
      await contentFiles.preflight(userId, organizationId!, postingRoleId);
    } else await contentFiles.preflight(userId, organizationId!);
    if (!contentFiles.storage.configured) throw new ContentStorageUnavailable();
    if (uploadsInFlight >= 2) throw new RateLimitError();
    uploadsInFlight++; claimed = true;
    const filename = decodeURIComponent(request.headers.get("x-file-name") ?? ""), mime = request.headers.get("content-type") ?? "";
    const uploadKey = request.headers.get("x-upload-key");
    let file;
    if (practiceLesson !== null) {
      const { advisorTraining } = await import("./advisor-training");
      const target = { lessonId: practiceLesson, taskId: request.headers.get("x-practice-task"),
        attempt: Number(request.headers.get("x-practice-attempt")), practiceRevision: request.headers.get("x-practice-revision"), uploadKey };
      if (practiceUpload === "file") {
        const saved = await advisorTraining.stageFile(userId, { ...target, filename, mime }, () => readUpload(request));
        return Response.json({ id: saved.id }, { headers: { "Cache-Control": "no-store" } });
      }
      if (practiceUpload === "submit") {
        if (!/^application\/json(?:;|$)/i.test(mime)) throw new NiceJobsError("Invalid submission.");
        const bytes = await readUpload(request, 512 * 1024);
        let payload: unknown;
        try { payload = JSON.parse(bytes.toString("utf8")); }
        catch { throw new NiceJobsError("Invalid submission."); }
        const { response, fileIds } = z.object({ response: z.string(), fileIds: z.array(z.uuid()).min(1) }).parse(payload);
        try {
          const saved = await advisorTraining.completeUpload(userId, { ...target, response, fileIds });
          return Response.json({ id: saved.id }, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const { PracticeUploadExpired } = await import("./advisor-training");
          if (error instanceof PracticeUploadExpired) {
            return Response.json({ error: error.message, expired: true }, { status: 409, headers: { "Cache-Control": "no-store" } });
          }
          throw error;
        }
      }
      // Older clients send one bounded multipart request.
      if (/^multipart\/form-data(?:;|$)/i.test(mime)) {
        const saved = await advisorTraining.submitFiles(userId, target, () => readPracticeUpload(request));
        return Response.json({ id: saved.id }, { headers: { "Cache-Control": "no-store" } });
      }
      file = await advisorTraining.submitFile(userId, { ...target, filename, mime }, () => readUpload(request));
    } else {
      file = await contentFiles.upload(userId, { organizationId, ...(postingRoleId && { postingRoleId }), idempotencyKey: uploadKey, filename, mime }, await readUpload(request));
    }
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
    const practiceAttempt = url.searchParams.get("practiceAttempt");
    const previewPage = url.searchParams.get("previewPage");
    if (previewPage !== null && practiceAttempt === null) throw new AccessError("Practice preview unavailable.");
    const jobApplication = url.searchParams.get("jobApplication"), jobVersion = url.searchParams.get("jobVersion");
    const levelJob = url.searchParams.get("levelJob");
    let file;
    if (practiceAttempt !== null) {
      const reviewing = portal && await requestJobsWorkspace() === "admin";
      if (previewPage !== null && !reviewing) throw new AccessError("Open the admin panel");
      file = await (await import("./advisor-training")).advisorTraining.practiceAttachment(userId, z.uuid().parse(practiceAttempt),
        z.uuid().parse(versionId), reviewing);
      if (previewPage !== null) {
        const page = Number(z.string().regex(/^[1-9]\d{0,8}$/).parse(previewPage));
        if (!contentFiles.storage.configured) throw new ContentStorageUnavailable();
        const { practicePreview } = await import("./practice-preview");
        return await practicePreview(file, contentFiles.storage, page, request.signal);
      }
    } else if (levelJob !== null) {
      const jobKey = z.string().min(1).max(77).parse(levelJob);
      file = await (await import("./applications")).applicationService.jobResourceFile(userId, { jobKey }, versionId);
    } else if (jobApplication !== null) {
      file = await (await import("./applications")).applicationService.jobResourceFile(userId, jobApplication, versionId);
    } else if (jobVersion !== null) {
      if (!portal || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel");
      file = await (await import("./service")).niceJobsService.postingFile(userId, z.string().min(1).max(200).parse(jobVersion),
        z.uuid().parse(url.searchParams.get("role")), z.uuid().parse(versionId));
    } else file = lessonId
      ? await (await import("./advisor-training")).advisorTraining.attachment(userId, lessonId, versionId, portal && await requestJobsWorkspace() === "admin")
      : await contentFiles.authorizeDownload(userId, versionId, management, reference);
    if (!contentFiles.storage.configured) throw new ContentStorageUnavailable();
    const preview = url.searchParams.get("preview") === "true" && ["IMAGE", "AUDIO", "VIDEO"].includes(file.mediaType);
    const filename = encodeURIComponent(file.filename).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
    const responseHeaders = new Headers({ "Content-Type": file.mime, "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'", "Cross-Origin-Resource-Policy": "same-origin" });
    return await contentFiles.storage.serve(file, responseHeaders, request.headers.get("range"));
  } catch (error) { return failure(error); }
}
