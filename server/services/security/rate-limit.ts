import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";

export class RateLimitError extends Error {
  constructor() {
    super("Too many requests. Try again later.");
  }
}
export function securityKey(category: string, identifier: string) {
  return category + ":" + createHash("sha256").update(identifier).digest("hex");
}
export function createSecurityLimiter(
  client: Pick<PrismaClient, "$queryRaw"> = prisma,
  now = () => new Date(),
) {
  return async function consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ) {
    if (
      !key ||
      key.length > 200 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      !Number.isInteger(windowSeconds) ||
      windowSeconds < 1
    )
      throw new Error("Invalid rate policy");
    const time = now(),
      windowStart = new Date(
        Math.floor(time.getTime() / (windowSeconds * 1000)) *
          windowSeconds *
          1000,
      );
    const expiresAt = new Date(windowStart.getTime() + windowSeconds * 1000);

    // Only the logical window key should conflict when requests arrive together.
    const id = randomUUID();
    const [bucket] = await client.$queryRaw<{ count: number }[]>`
      WITH expired AS (
        SELECT id FROM "SecurityRateBucket" WHERE "expiresAt" <= ${time}
        ORDER BY "expiresAt" LIMIT 32 FOR UPDATE SKIP LOCKED
      ), purge AS (DELETE FROM "SecurityRateBucket" WHERE id IN (SELECT id FROM expired))
      INSERT INTO "SecurityRateBucket" ("id", "key", "windowStart", "expiresAt", "count")
      VALUES (${id}, ${key}, ${windowStart}, ${expiresAt}, 1)
      ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "SecurityRateBucket"."count" + 1
      RETURNING "count"`;
    if (!bucket || bucket.count > limit)
      throw new RateLimitError();
  };
}
export const consumeSecurityBudget = createSecurityLimiter();
