ALTER TABLE "NiceJobsKnowledgeVersion"
  ADD COLUMN "recipientUserId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "recipientAcknowledgedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "NiceJobsKnowledgeVersion_registered_recipient_check"
    CHECK (("audience" = 'REGISTERED_USER') = ("recipientUserId" IS NOT NULL));

CREATE INDEX "NiceJobsKnowledgeVersion_recipientUserId_status_publishedAt_idx"
  ON "NiceJobsKnowledgeVersion" ("recipientUserId", "status", "publishedAt");
