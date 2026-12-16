ALTER TABLE "NiceJobsWalletAdjustment" ADD COLUMN "jobBonus" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "NiceJobsWalletAdjustment_active_job_bonus"
  ON "NiceJobsWalletAdjustment" ("walletId")
  WHERE "jobBonus" AND "status" <> 'REJECTED';
