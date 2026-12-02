import { PrismaClient } from "@prisma/client";
import { guardWrite } from "./write-guards";

export function createClient(datasourceUrl?: string): PrismaClient {
  const db = new PrismaClient({ datasourceUrl: datasourceUrl ?? process.env.NICEJOBS_POSTGRES_URL, log: [] });
  return db.$extends({
    query: { $allModels: { $allOperations({ model, operation, args, query }) {
      return query(guardWrite(model, operation, args) as typeof args);
    } } }
  }) as unknown as PrismaClient;
}
const shared = globalThis as typeof globalThis & { niceJobsPrisma?: PrismaClient };
export const prisma = shared.niceJobsPrisma ?? createClient();
if (process.env.NODE_ENV !== "production") shared.niceJobsPrisma = prisma;
