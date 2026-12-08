-- A participant can skip before choosing a language or opening a playback session.
ALTER TABLE "NiceJobsRegistration"
  ALTER COLUMN "introSessionId" DROP NOT NULL,
  ALTER COLUMN "introLanguage" DROP NOT NULL,
  ALTER COLUMN "introCompletedAt" DROP NOT NULL;
