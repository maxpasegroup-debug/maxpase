import { ZodError } from "zod";
import { validateRuntimeEnvironment } from "@server/config";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { niceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { emailAuthSettings, EmailAuthUnavailable } from "@server/services/auth/resend-otp";
import { AdminProvisionError, prepareNiceJobsAdmin } from "@server/services/nicejobs/provision-admin";
import { RateLimitError } from "@server/services/security/rate-limit";

async function main() {
  validateRuntimeEnvironment();
  emailAuthSettings(process.env);
  const appointment = await prepareNiceJobsAdmin(prisma, {
    name: process.env.NICEJOBS_ADMIN_NAME, email: process.env.NICEJOBS_ADMIN_EMAIL, phone: process.env.NICEJOBS_ADMIN_PHONE,
  });
  if (appointment.active) {
    console.log("The requested Nice Jobs administrator is already active.");
    return;
  }
  await niceJobsDirectorInvite.sendOperatorEmailInvite(appointment.userId);
  console.log("The Nice Jobs administrator invitation is awaiting email verification.");
}

main().catch(error => {
  if (error instanceof AdminProvisionError || error instanceof AccessError || error instanceof EmailAuthUnavailable || error instanceof RateLimitError) console.error(error.message);
  else if (error instanceof ZodError) console.error("Check the admin name, email, mobile number with country code, and runtime settings.");
  else console.error("Could not provision the Nice Jobs administrator. Check the service configuration and database.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
