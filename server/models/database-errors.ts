export function databaseUnreachable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const { code, errorCode } = error as { code?: string; errorCode?: string };
  return ["P1001", "P1002", "P1017"].includes(code ?? errorCode ?? "")
    || (error.name === "PrismaClientInitializationError" && /error occurred during DNS resolution/i.test(error.message));
}
