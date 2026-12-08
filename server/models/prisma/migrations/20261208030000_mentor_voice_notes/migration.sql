CREATE TABLE "NiceJobsMentorVoiceNote" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "divisionId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestId" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "digest" TEXT NOT NULL,
  "durationMs" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "NiceJobsMentorVoiceNote_userId_requestId_key" ON "NiceJobsMentorVoiceNote" ("userId", "requestId");
CREATE INDEX "NiceJobsMentorVoiceNote_divisionId_createdAt_id_idx" ON "NiceJobsMentorVoiceNote" ("divisionId", "createdAt", "id");
