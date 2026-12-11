import type { Person, Prisma, User } from "@prisma/client";
import { accountActions } from "@client/lib/nicejobs-account-status";
import { AccessError } from "../authorization/engine";
import { accountPortalRealm } from "./account-realm";

export class JobsAccountRestricted extends AccessError {
  constructor(status: "deactivated" | "suspended") {
    super(`Your account is ${status}. Contact support for help.`);
  }
}

type PinAccount = Pick<User, "id" | "status" | "jobsPinHash"> & { person: Pick<Person, "status" | "metadata"> | null };

// The caller locks the current account and supplies the hash verified by PIN sign-in.
export async function requireActivePinAccount(db: Prisma.TransactionClient, user: PinAccount | null, verifiedHash: string) {
  if (!user?.person || user.jobsPinHash !== verifiedHash || accountPortalRealm(user.person.metadata) !== "jobs" ||
    user.status === "ARCHIVED" || user.person.status === "ARCHIVED") throw new AccessError("Account unavailable");
  if (user.status === "INACTIVE" || user.person.status === "INACTIVE") throw new JobsAccountRestricted("deactivated");
  if (user.status === "SUSPENDED") {
    // The admin's Deactivate action is stored as SUSPENDED. Other suspensions keep their own label.
    const lastChange = await db.auditEvent.findFirst({ where: {
      entityType: "User", entityId: user.id, result: "SUCCESS", action: { in: [accountActions.DEACTIVATE.event, accountActions.REACTIVATE.event] },
    }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { action: true } });
    throw new JobsAccountRestricted(lastChange?.action === accountActions.DEACTIVATE.event ? "deactivated" : "suspended");
  }
  if (user.person.status === "SUSPENDED") throw new JobsAccountRestricted("suspended");
}
