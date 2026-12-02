import { prisma } from "@server/models/db";
import { validateRuntimeEnvironment } from "@server/config";
import { assertJobsPinReady } from "@server/services/auth/jobs-pin";
import { emailAuthSettings } from "@server/services/auth/resend-otp";
import { safeDiagnostic, failureReason } from "@server/services/security/diagnostics";
import { verifyDatabaseReadiness } from "@server/services/security/readiness";
import { privateContentStorage } from "@server/services/nicejobs/content-storage";
export async function GET() {
  try {
    validateRuntimeEnvironment();
    if (process.env.NODE_ENV === "production") {
      assertJobsPinReady();
      emailAuthSettings();
    }
    await verifyDatabaseReadiness(prisma);
    if (process.env.NODE_ENV === "production") await privateContentStorage().available();
    return Response.json({ status: "ready" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const correlationId = safeDiagnostic("readiness_failed", undefined, { stage: "readiness", reason: failureReason(error, "readiness") });
    return Response.json({ status: "unavailable", correlationId }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
