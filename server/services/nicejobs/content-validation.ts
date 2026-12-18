import { fileTypeFromBuffer } from "file-type";
import { extname } from "node:path";
import { officeDocumentTypes } from "./advisor-lesson";
import { validateOfficeDocument } from "./practice-documents";
import { NiceJobsError } from "./input";
import { MAX_CONTENT_BYTES, MAX_CONTENT_MB } from "./content-limits";

export { MAX_CONTENT_BYTES } from "./content-limits";
const types: Record<string, { extensions: string[]; mediaType: string }> = {
  "image/png": { extensions: [".png"], mediaType: "IMAGE" },
  "image/jpeg": { extensions: [".jpg", ".jpeg"], mediaType: "IMAGE" },
  "image/webp": { extensions: [".webp"], mediaType: "IMAGE" },
  "application/pdf": { extensions: [".pdf"], mediaType: "PDF" },
  "video/mp4": { extensions: [".mp4"], mediaType: "VIDEO" },
  "video/webm": { extensions: [".webm"], mediaType: "VIDEO" },
  "audio/mpeg": { extensions: [".mp3"], mediaType: "AUDIO" },
  "audio/wav": { extensions: [".wav"], mediaType: "AUDIO" },
  "audio/x-m4a": { extensions: [".m4a"], mediaType: "AUDIO" }
};
export async function validateContentFile(filename: string, declaredMime: string, bytes: Uint8Array, scope: "library" | "practice" = "library") {
  if (!filename || filename.length > 180 || /[\\/:<>"|?*]/.test(filename) || Array.from(filename).some(c=>c.codePointAt(0)!<32 || c.codePointAt(0)===127 || c.codePointAt(0)!>=0x202a && c.codePointAt(0)!<=0x202e || c.codePointAt(0)!>=0x2066 && c.codePointAt(0)!<=0x2069) || filename.startsWith(".") || filename.endsWith(".") || filename.endsWith(" ")) throw new NiceJobsError("Use a plain filename without paths or special characters");
  if (!bytes.byteLength || bytes.byteLength > MAX_CONTENT_BYTES) throw new NiceJobsError(`Choose a nonempty file up to ${MAX_CONTENT_MB} MB.`);
  const extension = extname(filename).toLowerCase();
  const declared = declaredMime.split(";")[0].trim().toLowerCase();
  if (scope === "practice" && Object.hasOwn(officeDocumentTypes, extension)) {
    return validateOfficeDocument(filename, extension as keyof typeof officeDocumentTypes, declared, bytes);
  }
  if (!Object.values(types).some(rule => rule.extensions.includes(extension))) throw new NiceJobsError("This extension is not supported");
  // Reject archive/executable/XML payloads before the detector can inspect their inner formats.
  const head = Buffer.from(bytes.subarray(0,16));
  const expectedPrefix = [".png"].includes(extension) ? head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : [".jpg",".jpeg"].includes(extension) ? head[0] === 255 && head[1] === 216 : [".webp",".wav"].includes(extension) ? head.subarray(0,4).toString() === "RIFF" : extension === ".pdf" ? head.subarray(0,5).toString() === "%PDF-" : [".mp4",".m4a"].includes(extension) ? head.subarray(4,8).toString() === "ftyp" : extension === ".webm" ? head.subarray(0,4).equals(Buffer.from([26,69,223,163])) : head.subarray(0,3).toString() === "ID3" || head[0] === 255;
  if (!expectedPrefix) throw new NiceJobsError("File bytes do not match the selected format");
  let detected;
  try { detected = await fileTypeFromBuffer(bytes); } catch { throw new NiceJobsError("This file cannot be identified safely"); }
  const rule = detected && types[detected.mime];
  if (!detected || !rule || !rule.extensions.includes(extname(filename).toLowerCase())) throw new NiceJobsError("File contents and extension must match a supported image, PDF, audio or video format");
  if (declared && declared !== "application/octet-stream" && declared !== detected.mime && !(detected.mime === "audio/wav" && declared === "audio/x-wav") && !(detected.mime === "audio/x-m4a" && declared === "audio/mp4")) throw new NiceJobsError("The declared file type does not match its contents");
  if (rule.mediaType === "PDF") {
    const pdf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = pdf.length;
    while (end > 0) {
      const last = pdf[end - 1];
      if (last !== 32 && last !== 160 && (last < 9 || last > 13)) break;
      end--;
    }
    const invalidPdf = "Use a complete PDF without scripts, automatic actions, encryption or embedded files";
    if (pdf.toString("latin1", Math.max(0, end - 5), end) !== "%%EOF") throw new NiceJobsError(invalidPdf);
    // Overlap covers the longest keyword and its delimiter across chunk boundaries.
    const chunkSize = 1024 * 1024;
    for (let offset = 0; offset < end; offset += chunkSize) {
      const text = pdf.toString("latin1", Math.max(0, offset - 16), Math.min(end, offset + chunkSize));
      if (/\/(?:JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|Encrypt)(?=\W)/.test(text)) throw new NiceJobsError(invalidPdf);
    }
  }
  return { filename, mime: detected.mime, mediaType: rule.mediaType, bytes: bytes.byteLength };
}
