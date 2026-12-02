import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";

const connectionError = { code: "P2010", meta: { message: 'transaction aborted (40001)' } };
const read = async () => ["application"];

it("starts a fresh workspace read after a transient PostgreSQL error", async () => {
  const transaction = vi.fn().mockRejectedValueOnce(connectionError).mockResolvedValueOnce(["application"]);
  const client = { $transaction: transaction } as unknown as PrismaClient;
  await expect(readTransaction(client, read)).resolves.toEqual(["application"]);
  expect(transaction).toHaveBeenCalledTimes(2);
  expect(transaction).toHaveBeenLastCalledWith(read, { maxWait: 5000, timeout: 30000, isolationLevel: "RepeatableRead" });
});

it.each([new AccessError("Access denied"), { code: "P2010", meta: { message: "Invalid query" } }, connectionError])("preserves the final read error", async error => {
  const transaction = vi.fn().mockRejectedValue(error);
  const client = { $transaction: transaction } as unknown as PrismaClient;
  await expect(readTransaction(client, read)).rejects.toBe(error);
  expect(transaction).toHaveBeenCalledTimes(error === connectionError ? 2 : 1);
});
