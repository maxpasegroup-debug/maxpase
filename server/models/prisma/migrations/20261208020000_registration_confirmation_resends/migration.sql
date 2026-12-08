ALTER TABLE "NiceJobsRegistration" ADD COLUMN "emailGeneration" INTEGER NOT NULL DEFAULT 0 CHECK ("emailGeneration" >= 0);
