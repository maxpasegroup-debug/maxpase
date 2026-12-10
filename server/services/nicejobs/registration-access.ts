import type { NiceJobsRegistration } from "@prisma/client";
import { prisma } from "@server/models/db";

import { readRegistrationProgress } from "./registration-approval";

export function registrationStep(row: Pick<NiceJobsRegistration, "status" | "emailProviderId" | "emailSentAt"> | null) {
  if (!row) return 1;
  switch (row.status) {
    case "DRAFT": case "ADDITIONAL_INFORMATION_REQUIRED": return 2;
    case "DOCUMENT_REVIEW": return 3;
    case "DOCUMENT_ACCEPTANCE": return 4;
    case "APPROVED": return row.emailSentAt || row.emailProviderId ? 7 : 6;
    default: return 5;
  }
}
export function registrationApproved(step: ReturnType<typeof registrationStep>) {
  return step === 6 || step === 7;
}
export function registrationPath(step: number, paths: { signup: string; gateway: string }) {
  if (step === 1) return paths.signup + "/introduction";
  if (step === 2) return paths.signup + "/about-you";
  return step === 7 ? paths.gateway : paths.signup + "/complete";
}
export async function currentRegistrationStep(userId: string) {
  return registrationStep(await readRegistrationProgress(prisma, userId, () => prisma.niceJobsRegistration.findUnique({
    where: { userId }, select: { status: true, updatedAt: true, emailProviderId: true, emailSentAt: true }
  })));
}
