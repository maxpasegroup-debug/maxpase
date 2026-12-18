import { detectCfbf } from "@file-type/cfbf";
import { fileTypeFromBuffer } from "file-type";
import { officeDocumentTypes } from "./advisor-lesson";
import { NiceJobsError } from "./input";

type OfficeExtension = keyof typeof officeDocumentTypes;

const legacyStreams = {
  ".doc": ["WordDocument"],
  ".xls": ["Workbook", "Book"],
  ".ppt": ["PowerPoint Document"],
};
const packageParts = { ".docx": "word/document.xml", ".xlsx": "xl/workbook.xml", ".pptx": "ppt/presentation.xml" };
const compoundSignature = Buffer.from("d0cf11e0a1b11ae1", "hex");
const zipHeader = Buffer.from("504b0304", "hex");
const directoryEnd = Buffer.from("504b0506", "hex");

// The legacy detector reads up to the root entry. Bound its offset before passing it untrusted bytes.
function legacyDocument(data: Buffer, extension: keyof typeof legacyStreams) {
  if (data.length < 512 || !data.subarray(0, 8).equals(compoundSignature)) return false;
  const shift = data.readUInt16LE(30);
  if (shift !== 9 && shift !== 12) return false;
  const sector = 2 ** shift;
  const root = (data.readUInt32LE(48) + 1) * sector;
  if (data.length % sector || root + sector > data.length || data[root + 66] !== 5) return false;
  const hasStream = (name: string) => data.includes(Buffer.from(name + "\0", "utf16le"));
  return legacyStreams[extension].some(hasStream) && !hasStream("VBA") && !hasStream("EncryptedPackage");
}

// Check the ZIP directory without extracting the document or expanding its embedded media.
function packagedDocument(data: Buffer, extension: keyof typeof packageParts) {
  if (!data.subarray(0, 4).equals(zipHeader)) return false;
  const end = data.lastIndexOf(directoryEnd);
  if (end < 0 || end + 22 > data.length || end + 22 + data.readUInt16LE(end + 20) !== data.length) return false;
  const start = data.readUInt32LE(end + 16);
  if (start + data.readUInt32LE(end + 12) !== end) return false;
  let main = false;
  let manifest = false;
  for (let offset = start; offset < end;) {
    if (offset + 46 > end || data.readUInt32LE(offset) !== 0x02014b50 || (data.readUInt16LE(offset + 8) & 1)) return false;
    const length = data.readUInt16LE(offset + 28);
    const next = offset + 46 + length + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
    if (next > end) return false;
    const name = data.toString("utf8", offset + 46, offset + 46 + length);
    if (/(?:^|\/)vbaProject\.bin$|(?:^|\/)activeX\//i.test(name)) return false;
    if (name === packageParts[extension]) main = true;
    if (name === "[Content_Types].xml") manifest = true;
    offset = next;
  }
  return main && manifest;
}

export async function validateOfficeDocument(filename: string, extension: OfficeExtension, declared: string, bytes: Uint8Array) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const legacy = extension === ".doc" || extension === ".xls" || extension === ".ppt";
  const valid = legacy ? legacyDocument(data, extension) : packagedDocument(data, extension);
  if (!valid) throw new NiceJobsError("Choose a complete Word, Excel or PowerPoint file without macros or password protection.");
  const mime = officeDocumentTypes[extension];
  const detected = await fileTypeFromBuffer(bytes, legacy ? { customDetectors: [detectCfbf] } : undefined).catch(() => undefined);
  if (detected?.mime !== mime) throw new NiceJobsError("The document contents must match its file extension.");
  const container = legacy ? ["application/x-cfb", "application/x-ole-storage"] : ["application/zip", "application/x-zip-compressed"];
  if (declared && declared !== "application/octet-stream" && declared !== mime && !container.includes(declared)) {
    throw new NiceJobsError("The declared file type does not match its contents");
  }
  return { filename, mime, mediaType: "DOCUMENT", bytes: bytes.byteLength };
}
