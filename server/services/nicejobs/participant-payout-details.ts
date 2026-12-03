import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { jobsPinInput } from "@server/services/auth/jobs-phone";
import { verifyJobsPin } from "@server/services/auth/jobs-pin";
import { AccessError } from "@server/services/authorization/engine";
import { requirePortalAccess } from "@server/services/portals/policy";
import { createSecurityLimiter, securityKey } from "@server/services/security/rate-limit";

const fieldErrors = {
  accountHolderName: "Enter the account holder’s name as it appears on the bank account (2–100 characters).",
  bankName: "Enter the bank name (2–100 characters).",
  ifsc: "Enter an 11-character IFSC with four letters followed by zero and six letters or digits.",
  accountNumber: "Enter a bank account number with 6–20 digits.",
  confirmAccountNumber: "Enter the same account number in both fields.",
  currentPin: "Enter your six-digit sign-in PIN.",
  expectedRevision: "Refresh the page and try again.",
};
const name = z.string().trim().min(2).max(100).regex(/\p{L}/u).refine(value => !/\p{Cc}/u.test(value));
const digits = z.string().trim().regex(/^[0-9]{6,20}$/);
const bankDetails = z.object({
  accountHolderName: name,
  bankName: name,
  ifsc: z.string().trim().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/).toUpperCase(),
  accountNumber: digits,
});
const payoutInput = bankDetails.extend({
  confirmAccountNumber: digits,
  currentPin: jobsPinInput,
  expectedRevision: z.union([z.number(), z.string().regex(/^(0|[1-9][0-9]{0,9})$/).transform(Number)])
    .pipe(z.number().int().min(0).max(2_147_483_646)),
}).strict().refine(values => values.accountNumber === values.confirmAccountNumber, { path: ["confirmAccountNumber"] });

export class PayoutDetailsError extends Error {
  constructor(readonly code: "INVALID_DETAILS" | "INVALID_PIN" | "CONFLICT" | "UNAVAILABLE", message: string) {
    super(message);
  }
}

export type ParticipantPayoutSummary = {
  accountHolderName: string;
  bankName: string;
  ifsc: string;
  accountLast4: string;
  revision: number;
  updatedAt: Date;
};

const unavailable = () => new PayoutDetailsError("UNAVAILABLE", "Bank and payout details are temporarily unavailable.");
const conflict = () => new PayoutDetailsError("CONFLICT", "Your payout details changed. Refresh the page and review them before saving.");
function encryptionKey() {
  const encoded = process.env.NICEJOBS_PAYOUT_DETAILS_KEY;
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) throw unavailable();
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) throw unavailable();
  return key;
}

const formatVersion = 1, nonceSize = 12, tagSize = 16;
function associatedData(userId: string, revision: number) {
  return Buffer.from(JSON.stringify(["NiceJobsPayoutDetail", formatVersion, userId, revision]));
}
function encrypt(key: Buffer, userId: string, revision: number, details: z.infer<typeof bankDetails>) {
  const nonce = randomBytes(nonceSize);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: tagSize });
  cipher.setAAD(associatedData(userId, revision));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(details), "utf8"), cipher.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([formatVersion]), nonce, cipher.getAuthTag(), encrypted]));
}
function decrypt(key: Buffer, userId: string, revision: number, blob: Uint8Array) {
  try {
    if (blob[0] !== formatVersion || blob.length <= 1 + nonceSize + tagSize) throw unavailable();
    const tagStart = 1 + nonceSize, ciphertextStart = tagStart + tagSize;
    const decipher = createDecipheriv("aes-256-gcm", key, blob.subarray(1, tagStart), { authTagLength: tagSize });
    decipher.setAAD(associatedData(userId, revision));
    decipher.setAuthTag(blob.subarray(tagStart, ciphertextStart));
    const clear = Buffer.concat([decipher.update(blob.subarray(ciphertextStart)), decipher.final()]);
    return bankDetails.parse(JSON.parse(clear.toString("utf8")));
  } catch {
    throw unavailable();
  }
}

async function participantAccess(db: Prisma.TransactionClient, userId: string) {
  const scope = await requirePortalAccess(db, userId, "jobs");
  const user = await db.user.findUnique({ where: { id: userId }, select: {
    status: true, jobsPinHash: true, person: { select: { id: true, status: true, metadata: true } },
  } });
  // requirePortalAccess already parses and validates the account metadata.
  const identity = JSON.parse(user?.person?.metadata ?? "{}");
  if (user?.status !== "ACTIVE" || user.person?.status !== "ACTIVE" ||
      identity?.authenticationRealm !== "jobs" || identity?.identitySource !== "SELF_REGISTRATION")
    throw new AccessError("Participant account unavailable.");
  return { divisionId: scope.divisionId, personId: user.person.id, pinHash: user.jobsPinHash };
}

export function createParticipantPayoutDetails(client: PrismaClient = prisma) {
  const consume = createSecurityLimiter(client);

  async function read(userId: string): Promise<ParticipantPayoutSummary | null> {
    return readTransaction(client, async db => {
      await participantAccess(db, userId);
      const key = encryptionKey();
      const record = await db.niceJobsPayoutDetail.findUnique({ where: { userId } });
      if (!record) return null;
      const { accountHolderName, bankName, ifsc, accountNumber } = decrypt(key, userId, record.revision, record.encryptedDetails);
      return { accountHolderName, bankName, ifsc, accountLast4: accountNumber.slice(-4), revision: record.revision, updatedAt: record.updatedAt };
    });
  }

  async function save(userId: string, raw: unknown): Promise<void> {
    const parsed = payoutInput.safeParse(raw);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      const message = typeof field === "string" && Object.hasOwn(fieldErrors, field)
        ? fieldErrors[field as keyof typeof fieldErrors] : "Check your bank details and try again.";
      throw new PayoutDetailsError("INVALID_DETAILS", message);
    }
    const { expectedRevision, currentPin, accountHolderName, bankName, ifsc, accountNumber } = parsed.data;
    const key = encryptionKey();
    // Commit the attempt independently so a rejected PIN still consumes the user's budget.
    await consume(securityKey("nicejobs:payout-details:pin", userId), 5, 900);
    await client.$transaction(async db => {
      // Keep the verified credential current through commit, even during a simultaneous PIN reset.
      await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR SHARE`;
      const owner = await participantAccess(db, userId);
      if (!owner.pinHash || !await verifyJobsPin(currentPin, owner.pinHash))
        throw new PayoutDetailsError("INVALID_PIN", "Check your current sign-in PIN.");

      const revision = expectedRevision + 1;
      const encryptedDetails = encrypt(key, userId, revision, { accountHolderName, bankName, ifsc, accountNumber });
      if (expectedRevision === 0) {
        const created = await db.niceJobsPayoutDetail.createMany({ data: [{ userId, revision, encryptedDetails }], skipDuplicates: true });
        if (created.count !== 1) throw conflict();
      } else {
        const previous = await db.niceJobsPayoutDetail.findUnique({ where: { userId } });
        if (previous?.revision !== expectedRevision) throw conflict();
        // A misconfigured replacement key must not overwrite the existing bank details.
        decrypt(key, userId, expectedRevision, previous.encryptedDetails);
        const changed = await db.niceJobsPayoutDetail.updateMany({ where: { userId, revision: expectedRevision }, data: { revision, encryptedDetails } });
        if (changed.count !== 1) throw conflict();
      }
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: owner.personId,
        organizationId: owner.divisionId, action: "nicejobs.participant.payout_details_saved", entityType: "NiceJobsPayoutDetail",
        entityId: userId, result: "SUCCESS" }) });
    }, { timeout: 30_000 });
  }
  return { read, save };
}

export const participantPayoutDetails = createParticipantPayoutDetails();
