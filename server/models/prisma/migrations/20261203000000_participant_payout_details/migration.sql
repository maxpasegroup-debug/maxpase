CREATE TABLE "public"."NiceJobsPayoutDetail" (
    "userId" TEXT NOT NULL,
    "encryptedDetails" BYTEA NOT NULL,
    "revision" INTEGER NOT NULL CHECK ("revision" > 0),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "NiceJobsPayoutDetail_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "NiceJobsPayoutDetail_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE NO ACTION DEFERRABLE INITIALLY IMMEDIATE
);
