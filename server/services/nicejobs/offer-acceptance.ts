import { createHash } from "node:crypto";

type IssuedOffer = {reference:string; number:number; snapshot:string};
export function acceptedOfferEvidence(offer:IssuedOffer) {
  return {
    acceptedOfferTerms:true as const,
    snapshotDigest:createHash("sha256").update(offer.snapshot).digest("hex"),
  };
}

export function matchesAcceptedOffer(history:string | null, offer:IssuedOffer & {status:string; acceptedAt:Date | null}) {
  if (!history || offer.status !== "ACCEPTED" || !offer.acceptedAt) return false;
  try {
    const data = JSON.parse(history);
    // Older acceptance events identify the immutable issued version by reference and number.
    return data?.offerReference === offer.reference && data.number === offer.number && data.status === "ACCEPTED"
      && data.acceptedOfferTerms !== false && (data.snapshotDigest === undefined
        || (data.acceptedOfferTerms === true && data.snapshotDigest === acceptedOfferEvidence(offer).snapshotDigest));
  } catch { return false; }
}

// Compare all issued terms, including nested policy and programme versions, independent of key order.
export function joinTermsDigest(terms: object) {
  const canonical = JSON.stringify(terms, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
  return createHash("sha256").update(canonical).digest("hex");
}
