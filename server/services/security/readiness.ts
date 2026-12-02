import type { PrismaClient } from "@prisma/client";
export async function verifyDatabaseReadiness(db: PrismaClient) {
  const [status] = await db.$queryRaw<{ writable: boolean }[]>`
    SELECT current_setting('transaction_read_only') = 'off' AS writable`;
  if (!status?.writable) throw new Error("Writable PostgreSQL database unavailable");
  const product = await db.product.findFirst({
    where: { slug: "nice-jobs" },
    select: { id: true },
  });
  if (!product) throw new Error("Nice Jobs foundation unavailable");
}
