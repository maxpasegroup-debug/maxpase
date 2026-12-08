CREATE TABLE "NiceJobsRegistrationPolicy" (
  key text NOT NULL CHECK (key IN ('participation', 'incentive')),
  version text NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  body text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  "publishedAt" timestamptz(3),
  "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (key, version),
  CHECK (NOT active OR "publishedAt" IS NOT NULL)
);
CREATE UNIQUE INDEX nicejobs_registration_current_policy ON "NiceJobsRegistrationPolicy" (key) WHERE active;
INSERT INTO "NiceJobsRegistrationPolicy" (key, version, title, body, active, "publishedAt") VALUES
('participation', '2026-12-08', 'NICEJOBS Participation Terms', 'NICEJOBS is a service of AIRA Skill City Private Limited. Registration and application are free. Provide accurate application information, protect your sign-in credentials and use the service lawfully.

Submit only information you are authorized to share. Use your own account and report suspected unauthorized use through NICEJOBS support.

Platform approval gives you access to the participant dashboard. Each published opportunity has its own eligibility criteria, responsibilities, training and offer terms. Review them before applying. Registration alone does not guarantee employment, work or income.', true, CURRENT_TIMESTAMP),
('incentive', '2026-12-08', 'NICEJOBS Participant Incentive Policy', 'Incentives depend on the published policy for the opportunity and the verified outcomes recorded for your work. Review the applicable eligibility requirements, rates and qualifying outcomes before accepting an opportunity.

An earning target or planning estimate is not a promise of payment. Where an admission or payment is a qualifying outcome, it must be independently verified before the incentive can be approved.

Your dashboard shows recorded earnings and payout history. Use participant support to request a review of a record. Any outstanding settlement is reviewed under the applicable opportunity policy.', true, CURRENT_TIMESTAMP);
ALTER TABLE "NiceJobsRegistrationDocument" ADD FOREIGN KEY (key, version)
  REFERENCES "NiceJobsRegistrationPolicy" (key, version) ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE FUNCTION nicejobs_protect_published_registration_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."publishedAt" IS NOT NULL THEN
    IF TG_OP = 'DELETE' OR (NEW.key, NEW.version, NEW.title, NEW.body, NEW."publishedAt", NEW."createdAt")
      IS DISTINCT FROM (OLD.key, OLD.version, OLD.title, OLD.body, OLD."publishedAt", OLD."createdAt") THEN
      RAISE EXCEPTION 'Published registration policy versions are immutable';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_published_registration_policy BEFORE UPDATE OR DELETE ON "NiceJobsRegistrationPolicy"
  FOR EACH ROW EXECUTE FUNCTION nicejobs_protect_published_registration_policy();
