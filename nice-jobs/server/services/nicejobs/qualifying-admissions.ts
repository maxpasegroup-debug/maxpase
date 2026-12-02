import type { Prisma } from "@prisma/client";
import { opportunityProfile } from "./opportunity-configuration";
import { independentAdmissionReviewer } from "./independent-review";

type Payment = { eventType:string; amountMinor:bigint|null; currency:string|null; externalTransactionId:string|null };

export function verifiedNetPayment(events: Payment[], currency: string) {
  let net = 0n;
  const transactions = new Set<string>();
  for (const event of events) {
    if (event.eventType === "ADMISSION_CANCELLED" || event.currency !== currency || !event.externalTransactionId ||
        !event.amountMinor || event.amountMinor <= 0n || !["PAYMENT_RECEIVED","PAYMENT_REFUNDED"].includes(event.eventType)) return null;
    const key = event.eventType + "/" + event.externalTransactionId;
    if (transactions.has(key)) return null;
    transactions.add(key);
    net += event.eventType === "PAYMENT_REFUNDED" ? -event.amountMinor : event.amountMinor;
  }
  return net;
}

type QualificationVisitor = ((id: string, verifiedAt: Date, referralId: string) => void)
  | { byOpportunity: (code: string | null, verifiedAt: Date) => void };

export async function qualifyingAdmissions(db: Prisma.TransactionClient, where: Prisma.NiceJobsAdmissionWhereInput, currency?: string, onQualify?: QualificationVisitor) {
  const attribute = typeof onQualify === "object";
  const template = { select: { code: true } } as const;
  const person = { select: { personId: true } } as const;
  const select = {
    id: true, referralId: true, verifiedAt: true, verifiedByUserId: true, recordedByUserId: true, verificationEvidenceReference: true,
    recordedBy: person, verifiedBy: person,
    referral: { select: { version: { select: { configuration: true } }, assignment: { select: { profile: person } } } },
    sourceEvents: { where: { status: "VERIFIED", eventType: { in: ["PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "ADMISSION_CANCELLED"] } },
      select: { eventType: true, amountMinor: true, currency: true, externalTransactionId: true } },
  } satisfies Prisma.NiceJobsAdmissionSelect;
  const partnerSelect = {
    ...select,
    referral: { select: {
      version: { select: { configuration: true, template } },
      assignment: { select: { profile: person, version: { select: { template } } } },
    } },
  } satisfies Prisma.NiceJobsAdmissionSelect;
  let count = 0;
  let after: string | undefined;
  for (;;) {
    const page = {
      where: { AND: [where, { status: "VERIFIED" }, ...(after ? [{ id: { gt: after } }] : [])] },
      orderBy: { id: "asc" as const }, take: 100,
    };
    const rows = attribute
      ? (await db.niceJobsAdmission.findMany({ ...page, select: partnerSelect })).map(row => {
        const code = row.referral.version.template.code;
        return { ...row, partnerCode: code === row.referral.assignment.version.template.code ? code : null };
      })
      : await db.niceJobsAdmission.findMany({ ...page, select });
    for (const row of rows) {
      const rule = opportunityProfile(row.referral.version.configuration)?.capacity;
      if (!rule || (currency && currency !== rule.currency) || !row.verifiedAt || !row.verificationEvidenceReference?.trim() || row.verifiedByUserId === row.recordedByUserId ||
          !independentAdmissionReviewer(row.verifiedBy?.personId, row.recordedBy.personId, row.referral.assignment.profile.personId)) continue;
      const net = verifiedNetPayment(row.sourceEvents, rule.currency);
      if (net === null || net < BigInt(rule.qualifyingPaymentMinor)) continue;
      count++;
      if (attribute) {
        const code = "partnerCode" in row && typeof row.partnerCode === "string" ? row.partnerCode : null;
        onQualify.byOpportunity(code, row.verifiedAt);
      } else {
        onQualify?.(row.id, row.verifiedAt, row.referralId);
      }
    }
    if (rows.length < 100) return count;
    after = rows[rows.length - 1].id;
  }
}
