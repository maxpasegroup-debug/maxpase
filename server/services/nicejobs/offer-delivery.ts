import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { operationalEvent } from "@server/services/domain/operational-events";
import { createApplicationService } from "./applications";
import { renderIssuedOffer } from "./offer-document";
import { sendOfferEmail } from "./offer-email";
import { printOfferPdf } from "./offer-pdf";

export const offerReceiptKey = (reference: string, accepted: boolean) =>
  (accepted ? "nicejobs:accepted-email:" : "nicejobs:offer-email:") + reference;

const delivery = {
  configured: () => !!process.env.RESEND_API_KEY && z.email().safeParse(process.env.NICEJOBS_AUTH_FROM).success,
  print: printOfferPdf, send: sendOfferEmail,
};

export function createOfferDelivery(client: PrismaClient, now = () => new Date(), mail = delivery) {
  const core = createApplicationService(client).internal;

  async function processOne(offerId: string, accepted: boolean) {
    if (!mail.configured()) return false;
    const key = { offerId, accepted };
    const at = now();
    // A lease lets another worker recover after a crash without sending concurrently.
    const lease = new Date(at.getTime() + 2 * 60_000);
    const claim = await client.niceJobsOfferEmail.updateMany({ where: { ...key, nextAttemptAt: { lte: at } }, data: { nextAttemptAt: lease } });
    if (!claim.count) return false;
    const owned = { ...key, nextAttemptAt: lease };
    const item = await client.niceJobsOfferEmail.findUnique({ where: { offerId_accepted: key },
      include: { offer: { include: { application: { select: { reference: true, candidateId: true,
        creator: { select: { id: true, email: true, emailVerifiedAt: true, status: true, personId: true } } } } } } } });
    if (!item) return false;
    const offer = item.offer, account = offer.application.creator;
    const reference = offerReceiptKey(offer.reference, accepted);
    if (await client.operationalEvent.findUnique({ where: { reference }, select: { id: true } })) {
      await client.niceJobsOfferEmail.deleteMany({ where: owned });
      return true;
    }
    const current = accepted ? offer.status === "ACCEPTED" && !!offer.acceptedAt :
      ["ISSUED", "VIEWED"].includes(offer.status) && (!offer.expiresAt || offer.expiresAt > at);
    if (!current || offer.activeKey !== offer.applicationId || !offer.issuedAt) {
      await client.niceJobsOfferEmail.deleteMany({ where: owned });
      return false;
    }
    if (!account.emailVerifiedAt || account.status !== "ACTIVE" || account.personId !== offer.application.candidateId) return false;
    // Reusing the exact PDF and recipient keeps the provider's idempotency payload stable on retries.
    if ((item.firstAttemptAt && at.getTime() - item.firstAttemptAt.getTime() >= 23 * 3600_000) ||
        (item.recipient && item.recipient !== account.email)) {
      await client.niceJobsOfferEmail.updateMany({ where: owned, data: { nextAttemptAt: null } });
      return false;
    }
    const application = await client.$transaction(async db => {
      const b = await core.boundary(db, account.id, true);
      return core.load(db, b, offer.application.reference, true);
    });
    const pdf = item.pdf ? Buffer.from(item.pdf) : await mail.print(renderIssuedOffer(offer, application.candidate.displayName).html);
    const ready = await client.niceJobsOfferEmail.updateMany({ where: { ...owned, offer: { activeKey: offer.applicationId,
      status: accepted ? "ACCEPTED" : { in: ["ISSUED", "VIEWED"] }, ...(!accepted && { OR: [{ expiresAt: null }, { expiresAt: { gt: now() } }] }),
      application: { creator: { id: account.id, email: account.email, emailVerifiedAt: { not: null }, status: "ACTIVE" } } } },
      data: { firstAttemptAt: item.firstAttemptAt ?? now(), ...(!item.pdf && { pdf: new Uint8Array(pdf), recipient: account.email }) } });
    if (!ready.count) return false;
    const receipt = await mail.send({ recipient: account.email, reference: offer.reference, accepted, pdf });
    await client.$transaction(async db => {
      await operationalEvent(db, { actorUserId: null, organizationId: application.divisionId, entityId: offer.id, entityType: "NiceJobsOffer",
        action: "nicejobs.offer.emailed", result: "SUCCESS", reference, metadata: { receipt } });
      await db.niceJobsOfferEmail.deleteMany({ where: key });
    });
    return true;
  }

  async function drain() {
    if (!mail.configured()) return;
    const rows = await client.niceJobsOfferEmail.findMany({ where: { nextAttemptAt: { lte: now() },
      offer: { application: { creator: { status: "ACTIVE", emailVerifiedAt: { not: null } } } } },
      orderBy: [{ nextAttemptAt: "asc" }, { offerId: "asc" }], take: 25, select: { offerId: true, accepted: true } });
    for (const row of rows) {
      try { await processOne(row.offerId, row.accepted); }
      catch { console.warn("NICEJOBS offer email is pending", { offerId: row.offerId }); }
    }
  }
  return { processOne, drain };
}
