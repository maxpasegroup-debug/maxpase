BEGIN;
CREATE TABLE "NiceJobsOfferEmail" (
  "offerId" text NOT NULL REFERENCES "NiceJobsOffer"(id) ON DELETE CASCADE ON UPDATE NO ACTION,
  accepted boolean NOT NULL,
  "nextAttemptAt" timestamptz(3) DEFAULT CURRENT_TIMESTAMP,
  "firstAttemptAt" timestamptz(3),
  recipient text,
  pdf bytea,
  PRIMARY KEY ("offerId", accepted)
);
CREATE INDEX "NiceJobsOfferEmail_nextAttemptAt_offerId_idx" ON "NiceJobsOfferEmail" ("nextAttemptAt", "offerId");

-- Pick up actionable offers, plus freshly accepted agreements still inside the provider retry window.
INSERT INTO "NiceJobsOfferEmail" ("offerId", accepted)
SELECT o.id, o.status = 'ACCEPTED' FROM "NiceJobsOffer" o
WHERE o."activeKey" = o."applicationId" AND o."issuedAt" IS NOT NULL
  AND ((o.status IN ('ISSUED', 'VIEWED') AND (o."expiresAt" IS NULL OR o."expiresAt" > now()))
    OR (o.status = 'ACCEPTED' AND o."acceptedAt" > now() - interval '23 hours'))
  AND NOT EXISTS (SELECT 1 FROM "OperationalEvent" e
    WHERE e.reference = (CASE WHEN o.status = 'ACCEPTED' THEN 'nicejobs:accepted-email:' ELSE 'nicejobs:offer-email:' END) || o.reference);
COMMIT;
