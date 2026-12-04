import { Prisma } from "@prisma/client";
import { expect, it } from "vitest";
import { databaseUnreachable } from "@server/models/database-errors";

const connectionMessage = "Invalid `prisma.niceJobsProgrammeVacancy.findMany()` invocation:\n\nCan't reach database server at `127.0.0.1:55433`";

it("recognizes a Prisma connection failure when the engine omits its error code", () => {
  const error = new Prisma.PrismaClientInitializationError(connectionMessage, Prisma.prismaVersion.client);
  expect(databaseUnreachable(error)).toBe(true);
});

it("keeps other initialization and application errors visible", () => {
  const error = new Prisma.PrismaClientInitializationError("Authentication failed against database server", Prisma.prismaVersion.client, "P1000");
  expect(databaseUnreachable(error)).toBe(false);
  expect(databaseUnreachable(new Error(connectionMessage))).toBe(false);
});
