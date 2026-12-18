-- AlterTable
ALTER TABLE "public"."NiceJobsLevelLead" ADD COLUMN     "admissionRef" TEXT,
ADD COLUMN     "admissionStatus" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN     "divisionId" TEXT,
ADD COLUMN     "incentivePaise" BIGINT,
ADD COLUMN     "jobTitle" TEXT,
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMPTZ(3),
ADD COLUMN     "reviewerId" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'DIRECT',
ADD COLUMN     "submittedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "public"."NiceJobsAdvisorLesson" ADD COLUMN     "managementRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "materialIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "publication" TEXT NOT NULL DEFAULT 'PUBLISHED',
ADD COLUMN     "publishedAt" TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "public"."NiceJobsLevelShare" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NiceJobsLevelShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."NiceJobsJobMilestone" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "divisionId" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "admissions" INTEGER NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "NiceJobsJobMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."NiceJobsJobBonusAward" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "awardedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NiceJobsJobBonusAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsLevelShare_token_key" ON "public"."NiceJobsLevelShare"("token");

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsLevelShare_companyId_personId_jobKey_key" ON "public"."NiceJobsLevelShare"("companyId", "personId", "jobKey");

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsJobMilestone_companyId_divisionId_jobKey_days_admis_key" ON "public"."NiceJobsJobMilestone"("companyId", "divisionId", "jobKey", "days", "admissions");

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsJobBonusAward_personId_milestoneId_key" ON "public"."NiceJobsJobBonusAward"("personId", "milestoneId");

-- CreateIndex
CREATE INDEX "NiceJobsLevelLead_companyId_divisionId_admissionStatus_subm_idx" ON "public"."NiceJobsLevelLead"("companyId", "divisionId", "admissionStatus", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NiceJobsLevelLead_companyId_admissionRef_key" ON "public"."NiceJobsLevelLead"("companyId", "admissionRef");

-- AddForeignKey
ALTER TABLE "public"."NiceJobsJobBonusAward" ADD CONSTRAINT "NiceJobsJobBonusAward_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "public"."NiceJobsJobMilestone"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

