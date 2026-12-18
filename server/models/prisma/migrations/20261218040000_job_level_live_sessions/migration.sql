ALTER TABLE "NiceJobsTrainingSession" ADD COLUMN "jobKey" TEXT;

-- A previous schedule may identify one job, several roles, or only a division.
-- Keep ambiguous records intact without exposing them to any level.
DO $$
DECLARE
  posting RECORD;
  config JSONB;
  roles JSONB;
  level_key TEXT;
BEGIN
  FOR posting IN
    SELECT v.id, v.configuration, t.code
    FROM "NiceJobsVersion" v JOIN "NiceJobsTemplate" t ON t.id = v."templateId"
    WHERE EXISTS (SELECT 1 FROM "NiceJobsTrainingSession" s WHERE s."versionId" = v.id)
  LOOP
    BEGIN
      config := COALESCE(posting.configuration, '{}')::jsonb;
    EXCEPTION WHEN invalid_text_representation THEN
      CONTINUE;
    END;
    IF jsonb_typeof(config) <> 'object' THEN CONTINUE; END IF;
    roles := config #> '{posting,roles}';
    IF roles IS NULL OR roles = '[]'::jsonb THEN
      level_key := posting.code;
    ELSIF jsonb_typeof(roles) <> 'array' THEN
      CONTINUE;
    ELSIF jsonb_array_length(roles) = 1 AND NULLIF(btrim(roles #>> '{0,id}'), '') IS NOT NULL THEN
      level_key := posting.code || '/' || (roles #>> '{0,id}');
    ELSE
      CONTINUE;
    END IF;
    UPDATE "NiceJobsTrainingSession" SET "jobKey" = level_key WHERE "versionId" = posting.id;
  END LOOP;
END $$;

ALTER TABLE "NiceJobsTrainingSession" ADD CONSTRAINT "NiceJobsTrainingSession_level_check"
  CHECK ("jobKey" IS NULL OR ("versionId" IS NOT NULL AND btrim("jobKey") <> ''));

CREATE INDEX "NiceJobsTrainingSession_level_idx"
  ON "NiceJobsTrainingSession" ("versionId", "jobKey", "divisionId", "startsAt", "id");
