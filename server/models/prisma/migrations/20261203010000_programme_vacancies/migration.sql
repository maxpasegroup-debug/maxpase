CREATE TABLE "NiceJobsProgrammeVacancy" (
    "programmeId" TEXT PRIMARY KEY REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "count" INTEGER NOT NULL CHECK ("count" >= 0)
);
