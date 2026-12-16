DROP INDEX "NiceJobsWalletAdjustment_active_job_bonus";
CREATE UNIQUE INDEX "NiceJobsWalletAdjustment_active_job_bonus"
  ON "NiceJobsWalletAdjustment" ("walletId")
  WHERE "jobBonus" AND "status" NOT IN ('REJECTED', 'CANCELLED', 'EXPIRED');
