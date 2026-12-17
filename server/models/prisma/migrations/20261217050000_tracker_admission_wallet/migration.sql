BEGIN;
ALTER TABLE "NiceJobsWalletLedger" ADD COLUMN "trackerParticipantId" text
  REFERENCES "NiceJobsTrackerParticipant"(id) ON DELETE RESTRICT ON UPDATE NO ACTION;
CREATE UNIQUE INDEX "NiceJobsWalletLedger_trackerParticipantId_key" ON "NiceJobsWalletLedger" ("trackerParticipantId");
ALTER TABLE "NiceJobsWalletLedger" DROP CONSTRAINT "NiceJobsWalletLedger_check";
ALTER TABLE "NiceJobsWalletLedger" ADD CONSTRAINT "NiceJobsWalletLedger_check" CHECK (
  status = 'POSTED' AND "amountMinor" BETWEEN -9000000000000 AND 9000000000000 AND "amountMinor" <> 0
  AND ((type = 'CREDIT' AND num_nonnulls("earningId", "trackerParticipantId") = 1 AND "amountMinor" > 0)
    OR ("trackerParticipantId" IS NULL AND (
      (type = 'SETTLEMENT' AND "statementId" IS NOT NULL AND "amountMinor" < 0)
      OR (type = 'ADJUSTMENT' AND "adjustmentId" IS NOT NULL)
      OR (type = 'REVERSAL' AND "adjustmentId" IS NOT NULL AND "reversesId" IS NOT NULL)))));
COMMIT;
