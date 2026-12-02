// Copy only files referenced by the destination database. Never change a file ID or overwrite an object.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { prisma } from "../models/db";
import { MAX_CONTENT_BYTES } from "../services/nicejobs/content-limits";
import { ContentObjectExists, r2ContentStorage } from "../services/nicejobs/r2-storage";

async function readLegacyFile(directory: string, file: { id: string; bytes: number }) {
  const filename = z.uuid().parse(file.id) + ".blob";
  if (!isAbsolute(directory) || await realpath(directory) !== resolve(directory)) throw new Error("Select the original private directory directly");
  const handle = await open(join(directory, filename), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== file.bytes || stat.size > MAX_CONTENT_BYTES) throw new Error("Invalid source file: " + file.id);
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

async function main() {
  const directory = process.env.NICEJOBS_CONTENT_DIR ?? resolve(".private/nicejobs-content");
  const destination = r2ContentStorage();
  await destination.available();
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  let after: string | undefined, count = 0;
  for (;;) {
    const files = await prisma.niceJobsContentFile.findMany({ where: after ? { id: { gt: after } } : {},
      orderBy: { id: "asc" }, take: 100, select: { id: true, bytes: true, digest: true } });
    if (!files.length) break;
    for (const file of files) {
      const bytes = await readLegacyFile(directory, file).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null; // New R2 uploads have no local source; verify them below.
      });
      if (bytes) {
        if (bytes.length !== file.bytes || digest(bytes) !== file.digest) throw new Error("Source file verification failed: " + file.id);
        try { await destination.write(file.id, bytes); } catch (error) { if (!(error instanceof ContentObjectExists)) throw error; }
      }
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
