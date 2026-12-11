import type { Prisma, LifecycleStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { accountActions, availableAccountActions } from "@client/lib/nicejobs-account-status";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { NiceJobsError } from "./input";

export const accountChange = z.object({
  targetId: z.string().trim().min(1).max(200),
  operation: z.enum(["DEACTIVATE", "REACTIVATE", "DELETE"]),
  expected: z.iso.datetime(), reason: plainText(400, 5), confirmed: z.literal(true),
}).strict();

type Account = { id: string; status: LifecycleStatus; updatedAt: Date };
type Actor = { userId: string; personId: string; divisionId: string };
const actions = Object.values(accountActions).map(action => action.event);

// Call only after resolving the target and the administrator's authority in this transaction.
export async function applyAccountChange(db: Prisma.TransactionClient, actor: Actor, account: Account, input: z.infer<typeof accountChange>) {
  if (account.id === actor.userId) throw new AccessError("Choose another account.");
  if (account.updatedAt.toISOString() !== input.expected || !availableAccountActions(account.status).includes(input.operation)) {
    throw new NiceJobsError("This account has changed. Refresh the record before making another change.");
  }
  const action = accountActions[input.operation];
  const changed = await db.user.updateMany({
    where: { id: account.id, status: account.status, updatedAt: account.updatedAt },
    data: { status: action.status, updatedAt: new Date(Math.max(Date.now(), account.updatedAt.getTime() + 1)),
      ...(input.operation === "DELETE" && { email: `deleted-${randomUUID()}@accounts.invalid`, jobsPhone: null,
        jobsPinHash: null, passwordHash: null }) },
  });
  if (!changed.count) throw new NiceJobsError("This account has changed. Refresh the record before making another change.");
  if (input.operation === "DELETE") {
    await db.person.updateMany({ where: { users: { some: { id: account.id }, every: { id: account.id } } },
      data: { email: null, phone: null } });
  }
  await db.session.deleteMany({ where: { userId: account.id } });
  await db.emailAuthChallenge.updateMany({ where: { userId: account.id, status: { in: ["PENDING", "SENT"] } },
    data: { status: "CANCELLED" } });
  await db.auditEvent.create({ data: buildAuditEventData({
    actorUserId: actor.userId, actorPersonId: actor.personId, organizationId: actor.divisionId,
    action: action.event, entityType: "User", entityId: account.id, result: "SUCCESS",
    metadata: { reason: input.reason, previousStatus: account.status, status: action.status },
  }) });
}

export async function accountHistory(db: Prisma.TransactionClient, divisionId: string, userId: string, after?: string) {
  const rows = await db.auditEvent.findMany({
    where: { organizationId: divisionId, entityType: "User", entityId: userId, result: "SUCCESS", action: { in: actions } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21,
    ...(after && { cursor: { id: z.string().max(200).parse(after) }, skip: 1 }),
    select: { id: true, action: true, createdAt: true, actorUserId: true, actorPerson: { select: { displayName: true } }, metadata: true },
  });
  const events = rows.slice(0, 20).map(row => {
    const action = Object.values(accountActions).find(action => action.event === row.action)!;
    return { id: row.id, action: action.history, at: row.createdAt,
      actor: row.actorPerson?.displayName ?? row.actorUserId, reason: JSON.parse(row.metadata ?? "{}").reason as string | undefined };
  });
  return { events, next: rows.length > 20 ? events[events.length - 1].id : null };
}
