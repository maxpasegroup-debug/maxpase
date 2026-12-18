import type { PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { r2ContentStorage } from "./r2-storage";

export async function removeExpiredPracticeFiles(client: PrismaClient, storage: Pick<ReturnType<typeof r2ContentStorage>, "rollback">, now = new Date()) {
  const expired = await client.niceJobsPracticeUpload.findMany({ where: { expiresAt: { lte: now } },
    select: { fileId: true, expiresAt: true }, orderBy: { expiresAt: "asc" }, take: 100 });
  for (const item of expired) {
    // Claim the row before touching storage. A concurrent submission may have already moved it to a review.
    const claimed = await client.niceJobsPracticeUpload.updateMany({ where: item, data: { expiresAt: new Date(0) } });
    if (!claimed.count) continue;
    try {
      await storage.rollback(item.fileId);
      await client.niceJobsPracticeUpload.deleteMany({ where: { fileId: item.fileId } });
    } catch {
      // Keep failed deletions marked as expired for the next pass.
      console.warn("Could not remove an expired practice attachment");
    }
  }
}

export function startPracticeUploadCleanup() {
  const storage = r2ContentStorage();
  let busy = false;
  const timer = setInterval(async () => {
    if (!storage.configured || busy) return;
    busy = true;
    try { await removeExpiredPracticeFiles(prisma, storage); }
    catch { console.warn("Practice attachment cleanup temporarily unavailable"); }
    finally { busy = false; }
  }, 60_000);
  timer.unref();
  return timer;
}
