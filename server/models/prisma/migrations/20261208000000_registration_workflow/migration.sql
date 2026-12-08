-- CreateTable
CREATE TABLE "public"."NiceJobsRegistration" (
    "userId" TEXT NOT NULL,
    "divisionId" TEXT NOT NULL,
    "introSessionId" TEXT NOT NULL,
    "introLanguage" TEXT NOT NULL,
    "introCompletedAt" TIMESTAMPTZ(3) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "answers" TEXT NOT NULL DEFAULT '{}',
    "submittedAt" TIMESTAMPTZ(3),
    "eligibility" TEXT,
    "reviewerUserId" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "remarks" TEXT,
    "emailRecipient" TEXT,
    "emailStatus" TEXT,
    "emailFirstAttemptAt" TIMESTAMPTZ(3),
    "emailNextAttemptAt" TIMESTAMPTZ(3),
    "emailProviderId" TEXT,
    "emailSentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NiceJobsRegistration_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."NiceJobsRegistrationDocument" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "presentedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "acceptedAt" TIMESTAMPTZ(3),

    CONSTRAINT "NiceJobsRegistrationDocument_pkey" PRIMARY KEY ("userId","key","version")
);

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsRegistration_introSessionId_key" ON "public"."NiceJobsRegistration"("introSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsRegistration_emailProviderId_key" ON "public"."NiceJobsRegistration"("emailProviderId");

-- CreateIndex
CREATE INDEX "NiceJobsRegistration_divisionId_status_userId_idx" ON "public"."NiceJobsRegistration"("divisionId", "status", "userId");

-- CreateIndex
CREATE INDEX "NiceJobsRegistration_status_emailNextAttemptAt_idx" ON "public"."NiceJobsRegistration"("status", "emailNextAttemptAt");

-- AddForeignKey
ALTER TABLE "public"."NiceJobsRegistration" ADD CONSTRAINT "NiceJobsRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NiceJobsRegistration" ADD CONSTRAINT "NiceJobsRegistration_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NiceJobsRegistration" ADD CONSTRAINT "NiceJobsRegistration_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "public"."Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NiceJobsRegistrationDocument" ADD CONSTRAINT "NiceJobsRegistrationDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."NiceJobsRegistration"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep the exact document presented and the first review and acceptance timestamps.
CREATE FUNCTION nicejobs_protect_registration_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR
     (NEW."userId", NEW.key, NEW.version, NEW.title, NEW.body, NEW."presentedAt")
       IS DISTINCT FROM (OLD."userId", OLD.key, OLD.version, OLD.title, OLD.body, OLD."presentedAt") OR
     (OLD."reviewedAt" IS NOT NULL AND NEW."reviewedAt" IS DISTINCT FROM OLD."reviewedAt") OR
     (OLD."acceptedAt" IS NOT NULL AND NEW."acceptedAt" IS DISTINCT FROM OLD."acceptedAt") THEN
    RAISE EXCEPTION 'Registration document evidence is immutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_registration_document BEFORE UPDATE OR DELETE ON "NiceJobsRegistrationDocument"
  FOR EACH ROW EXECUTE FUNCTION nicejobs_protect_registration_document();
ALTER TABLE "NiceJobsRegistrationDocument" ADD CHECK ("acceptedAt" IS NULL OR ("reviewedAt" IS NOT NULL AND "acceptedAt" >= "reviewedAt"));
