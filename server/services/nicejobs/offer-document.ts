import { documentTheme as theme } from "./document-theme";
import { PrismaClient, type NiceJobsOffer } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { operationalEvent } from "@server/services/domain/operational-events";
import { createApplicationService } from "./applications";
import { z } from "zod";
import { printOfferPdf } from "./offer-pdf";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const escapeOfferText = (value: unknown) => String(value ?? "Not configured").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
function emailSubject(value: string) {
  const chunks: string[] = []; let chunk = "";
  for (const character of value) {
    if (Buffer.byteLength(chunk + character) > 42) { chunks.push(chunk); chunk = ""; }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  return chunks.map(part => `=?UTF-8?B?${Buffer.from(part).toString("base64")}?=`).join("\r\n ");
}
// Embed the logo so a downloaded letter can be opened or printed offline.
let offerLogo: string | undefined;
export function renderIssuedOffer(offer: NiceJobsOffer, candidateName: string) {
  if (!offerLogo) {
    const asset = "client/public/images/nicejobs-open-door.png";
    offerLogo = readFileSync(existsSync(asset) ? asset : resolve("..", asset), "base64");
  }
  const reference = offer.reference;
  const snapshot = JSON.parse(offer.snapshot);
  const partner = snapshot.documentKind === "PARTNER_AGREEMENT";
  const fields = { Reference: reference, "Document version": offer.number, Participant: snapshot.candidateName ?? candidateName, [partner ? "Legal counterparty" : "Issuing organization"]: snapshot.legalEmployer?.legalName ?? snapshot.company, "Opportunity title": snapshot.jobTitle, Division: snapshot.division, Classification: snapshot.classification, Engagement: snapshot.engagement, Compensation: snapshot.compensation, Incentives: snapshot.incentives, "Programme duration": snapshot.programmeDuration, "One-time bonus": snapshot.bonus, Expectations: snapshot.expectations, "Training requirements": snapshot.trainingRequirements, "Rest and leave": snapshot.restLeave, "Exit conditions": snapshot.exitConditions, Terms: snapshot.terms, ...(partner ? { "Partner agreement version": snapshot.partnerAgreement?.version } : {}), Issued: offer.issuedAt?.toISOString(), Status: offer.status, Accepted: offer.acceptedAt?.toISOString() ?? "Not accepted", "Valid until": offer.expiresAt?.toISOString() ?? "No configured expiry", "Orientation completed": snapshot.preOffer?.orientationCompletedAt, "Policies acknowledged": snapshot.preOffer?.policiesAcceptedAt, "Training job version": snapshot.programme ? snapshot.jobVersion : undefined, "Training days": snapshot.programme?.durationDays, "Training calendar": snapshot.programme?.dayMode, "Training timezone": snapshot.programme?.timezone };
  const policies: { title: string; version: string; text: string }[] = snapshot.preOffer?.policies ?? [];
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offer ' + escapeOfferText(reference) + '</title><style>body{font:15px/1.5 system-ui;max-width:850px;margin:40px auto;padding:24px;color:' + theme.ink + '}dt{font-weight:700;margin-top:16px}dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}section p{white-space:pre-wrap;overflow-wrap:anywhere}@page{size:A4;margin:18mm} @media print{body{margin:0;padding:0;font-size:10pt}dt,h2{break-after:avoid}dt{margin-top:6px}dd{margin-left:0}section h2{font-size:13pt;margin:8px 0}section p{margin:4px 0}dd,p{orphans:3;widows:3}} h1{border-bottom:2px solid ' + theme.primary + ';padding-bottom:12px}</style><header><img width="148" height="36" alt="NiceJobs" src="data:image/png;base64,' + offerLogo + '"></header><h1>' + escapeOfferText(snapshot.title) + '</h1><dl>' + Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => '<dt>' + escapeOfferText(key) + '</dt><dd>' + escapeOfferText(value) + '</dd>').join('') + '</dl>' + policies.map(policy => '<section><h2>' + escapeOfferText(policy.title) + ' / Version ' + escapeOfferText(policy.version) + '</h2><p>' + escapeOfferText(policy.text) + '</p></section>').join('') + '</html>';
  return { html, partner, snapshot };
}
export function createOfferDocumentService(client: PrismaClient = prisma) {
  const core = createApplicationService(client).internal;
  async function download(userId: string, reference: string, format: "pdf" | "html" | "eml" = "pdf") {
    z.string().uuid().parse(reference);
    z.enum(["pdf", "html", "eml"]).parse(format);
    const document = await client.$transaction(async db => {
      const boundary = await core.boundary(db, userId, true);
      const offer = await db.niceJobsOffer.findUnique({ where: { reference } });
      if (!offer?.issuedAt) throw new AccessError("Offer unavailable");
      const application = await db.niceJobsApplication.findUniqueOrThrow({ where: { id: offer.applicationId }, select: { reference: true } });
      const owned = await core.load(db, boundary, application.reference, true);
      return { ...renderIssuedOffer(offer, owned.candidate.displayName), audit: { actorUserId: userId, actorPersonId: boundary.personId, organizationId: owned.divisionId, action: "nicejobs.offer.downloaded", entityType: "NiceJobsOffer", entityId: offer.id, result: "SUCCESS" as const, metadata: { offerReference: reference, number: offer.number, format } } };
    });
    const { html, partner, snapshot } = document;
    const stem = (partner ? "partner-agreement-" : "offer-") + reference;
    let content: string | Uint8Array<ArrayBuffer> = html;
    let contentType = "text/html; charset=utf-8";
    if (format !== "html") {
      const pdf = await printOfferPdf(html);
      if (format === "pdf") {
        content = new Uint8Array(pdf);
        contentType = "application/pdf";
      } else {
        const separator = "offer-" + randomUUID();
        const filename = stem + ".pdf";
        contentType = "message/rfc822";
        content = [
          "X-Unsent: 1", "To: ", "Subject: " + emailSubject(String(snapshot.title)), "MIME-Version: 1.0",
          `Content-Type: multipart/mixed; boundary="${separator}"`, "", "--" + separator,
          "Content-Type: text/plain; charset=utf-8", "", "My NICEJOBS document is attached.", "--" + separator,
          `Content-Type: application/pdf; name="${filename}"`, `Content-Disposition: attachment; filename="${filename}"`,
          "Content-Transfer-Encoding: base64", "", pdf.toString("base64").match(/.{1,76}/g)!.join("\r\n"), "--" + separator + "--", ""
        ].join("\r\n");
      }
    }
    await client.$transaction(db => operationalEvent(db, document.audit));
    return { html, content, contentType, filename: stem + "." + format };
  }
  return { download };
}
export const offerDocumentService = createOfferDocumentService();
