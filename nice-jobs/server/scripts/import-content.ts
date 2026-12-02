// Copy only files referenced by the destination database. Never change a file ID or overwrite an object.
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { prisma } from "../models/db";
import { localContentStorage } from "../services/nicejobs/content-storage";
import { ContentObjectExists, r2ContentStorage } from "../services/nicejobs/r2-storage";

async function main() {
  const source = localContentStorage(process.env.NICEJOBS_CONTENT_DIR ?? resolve(".private/nicejobs-content"));
  const destination = r2ContentStorage();
  await destination.available();
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  let after: string | undefined, count = 0;
  for (;;) {
    const files = await prisma.niceJobsContentFile.findMany({ where: after ? { id: { gt: after } } : {},
      orderBy: { id: "asc" }, take: 100, select: { id: true, bytes: true, digest: true } });
    if (!files.length) break;
    for (const file of files) {
      const bytes = await source.read(file.id);
      if (bytes.length !== file.bytes || digest(bytes) !== file.digest) throw new Error("Source file verification failed: " + file.id);
      try { await destination.write(file.id, bytes); } catch (error) { if (!(error instanceof ContentObjectExists)) throw error; }
      await destination.verify(file);
      const copy = await destination.read(file.id);
      if (copy.length !== file.bytes || digest(copy) !== file.digest) throw new Error("R2 file verification failed: " + file.id);
      count++;
    }
    after = files[files.length - 1].id;
  }
  console.log(`Verified ${count} referenced files in R2.`);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
