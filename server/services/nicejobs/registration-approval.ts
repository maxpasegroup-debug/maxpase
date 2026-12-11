import type { PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";

export const automaticApprovalStatus = "AWAITING_AUTOMATIC_APPROVAL";
const delayMs = 2 * 60_000;
type RegistrationState = { status: string; updatedAt: Date };

// This state is entered by final acceptance. It admits only the transition to approved.
export function approvalDueAt(row: RegistrationState) {
  return row.status === automaticApprovalStatus ? new Date(row.updatedAt.getTime() + delayMs) : null;
}

export function registrationApproval(email: string, now: Date) {
  return { status: "APPROVED", decidedAt: now, emailRecipient: email, emailStatus: "QUEUED", emailNextAttemptAt: now };
}

function due(now: Date) {
  return { status: automaticApprovalStatus, applicant: { status: { not: "ARCHIVED" as const } },
    updatedAt: { lte: new Date(now.getTime() - delayMs) } };
}

export async function approveDueRegistration(client: PrismaClient, userId: string, now = new Date()) {
  return client.$transaction(async db => {
    const where = { userId, ...due(now) };
    const row = await db.niceJobsRegistration.findFirst({ where, select: {
      divisionId: true, revision: true, applicant: { select: { email: true } }
    } });
    if (!row) return false;
    const claim = await db.niceJobsRegistration.updateMany({ where: { ...where, revision: row.revision },
      data: { ...registrationApproval(row.applicant.email, now), revision: { increment: 1 } } });
    if (!claim.count) return false;
    await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: null, organizationId: row.divisionId,
      entityType: "NiceJobsRegistration", entityId: userId, action: "nicejobs.registration.auto_approved",
      result: "SUCCESS", metadata: { revision: row.revision + 1, status: "APPROVED" } }) });
    return true;
  });
}

export async function readRegistrationProgress<T extends RegistrationState>(
  client: PrismaClient, userId: string, read: () => Promise<T | null>
) {
  const row = await read();
  const deadline = row && approvalDueAt(row);
  if (!deadline || deadline.getTime() > Date.now()) return row;
  await approveDueRegistration(client, userId);
  return read();
}

export async function processDueRegistrations(client: PrismaClient = prisma, now = new Date()) {
  const rows = await client.niceJobsRegistration.findMany({ where: due(now), select: { userId: true },
    orderBy: [{ updatedAt: "asc" }, { userId: "asc" }], take: 50 });
  for (const row of rows) await approveDueRegistration(client, row.userId, now);
}

export function startRegistrationApprovals() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await processDueRegistrations(); }
    catch { console.warn("NICEJOBS registration approval queue temporarily unavailable"); }
    finally { busy = false; }
  };
  void tick();
  const timer = setInterval(() => void tick(), 1_000);
  timer.unref();
  return timer;
}
