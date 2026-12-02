import type { Prisma, PrismaClient } from "@prisma/client";

export function transientDatabaseRead(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  if (["P1001", "P1002", "P1017", "P2024", "P2034"].includes(String(error.code))) return true;
  if (error.code !== "P2010" || !("meta" in error)) return false;
  const meta = error.meta;
  if (!meta || typeof meta !== "object") return false;
  if ("code" in meta && ["40001", "40P01"].includes(String(meta.code))) return true;
  return "message" in meta && typeof meta.message === "string" && /\b(?:40001|40P01)\b/.test(meta.message);
}

// Retry the whole read so its access checks and results come from the same transaction.
export async function readTransaction<T>(client: PrismaClient, read: (db: Prisma.TransactionClient) => Promise<T>) {
  const run = () => client.$transaction(read, { maxWait: 5_000, timeout: 30_000, isolationLevel: "RepeatableRead" });
  try {
    return await run();
  } catch (error) {
    if (!transientDatabaseRead(error)) throw error;
    return run();
  }
}
