import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { createContentFiles } from "../services/nicejobs/content-files";
import { createKnowledgeService } from "../services/nicejobs/knowledge";
import { openTestBucket } from "./test-r2-bucket";

export async function checkResourceStorage(db: PrismaClient, director: string, division: string) {
  const { storage, close } = await openTestBucket();
  const files = createContentFiles(db, storage);
  const knowledge = createKnowledgeService(db, undefined, undefined, storage);
  const objects = new Set<string>();
  try {
    const samples = [
      { filename: "practice.mp4", mime: "video/mp4", bytes: await readFile("../seed-data/nicejobs/media/welcome.mp4") },
      { filename: "practice.mp3", mime: "audio/mpeg", bytes: await readFile("assets/introductions/en.mp3") },
      { filename: "guide.pdf", mime: "application/pdf", bytes: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n") },
      { filename: "thumbnail.png", mime: "image/png", bytes: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+iEAAAAASUVORK5CYII=", "base64") },
    ];
    for (const sample of samples) {
      const input = { organizationId: division, filename: sample.filename, mime: sample.mime, idempotencyKey: randomUUID() };
      const [file, replay] = await Promise.all([files.upload(director, input, sample.bytes), files.upload(director, input, sample.bytes)]);
      objects.add(file.id);
      assert.equal(replay.id, file.id);
      const draft = await knowledge.mutate(director, { operation: "CREATE", kind: "RESOURCE", confirmed: true, idempotencyKey: randomUUID(),
        payload: { title: "Practice " + sample.filename, organizationId: division, audience: "DIVISION", resourceType: file.mediaType,
          privateReference: file.id, transcript: "Fictional training resource.", captions: "Training preview" } });
      const authorized = await files.authorizeDownload(director, draft.id, true);
      await assert.rejects(files.authorizeDownload(director, draft.id, false));
      assert.deepEqual((await files.download(director, draft.id, true)).bytes, sample.bytes);
      const response = await storage.serve(authorized, new Headers(), "bytes=1-7");
      assert.equal(response.status, 206);
      assert.equal(response.headers.get("content-range"), `bytes 1-7/${file.bytes}`);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), sample.bytes.subarray(1, 8));
      assert.equal((await storage.serve(authorized, new Headers(), "bytes=999999999-")).status, 416);
    }
    console.log("Verified private media and PDF uploads, concurrent retries, draft access, and streamed R2 byte ranges.");
  } finally {
    try { await Promise.all([...objects].map(id => storage.rollback(id))); } finally { await close(); }
  }
}
