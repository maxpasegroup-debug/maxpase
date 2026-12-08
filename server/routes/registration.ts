import { json, Router, type ErrorRequestHandler, type RequestHandler } from "express";
import { z } from "zod";
import { requests } from "../http/context";
import { requestContext, setResponseCookies } from "../http/request";
import { requireBrowserCsrf } from "../http/csrf";
import { getRegistrationIdentity, getWorkspacePortalSession } from "../services/portals/session";
import { requestPortal } from "../services/portals/request";
import { readJobsIntroCompletion, clearJobsIntroCompletion } from "../services/auth/jobs-intro-proof";
import { AccessError } from "../services/authorization/engine";
import { RateLimitError, consumeSecurityBudget, securityKey } from "../services/security/rate-limit";
import { registrationService, registrationStep, registrationDraft, reviewDecisions } from "../services/nicejobs/registration";
import { NiceJobsError } from "../services/nicejobs/input";
import { directoryQuery, registrationDirectory } from "../services/nicejobs/registration-directory";
import { registrationPolicies } from "../services/nicejobs/registration-documents";
import { registrationMail } from "../services/nicejobs/registration-email";

// All ownership and review transitions use the same services as the HTML forms.
export const registrationApi = Router({ caseSensitive: true });
const self = "/api/jobs/onboarding", queue = "/api/jobs/admin/registrations";
const revision = z.number().int().nonnegative();
const application = z.object({ revision, answers: registrationDraft.partial().strict(), consent: z.literal("accepted").optional() }).strict();
const versions = z.object({ participation: z.string().min(1).max(100), incentive: z.string().min(1).max(100) }).strict();
const id = z.string().min(1).max(200);

function authenticated(admin: boolean): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const context = requestContext(req);
    await requests.run(context, async () => {
      const { site } = await requestPortal("jobs");
      const session = admin ? await getWorkspacePortalSession(site) : (await getRegistrationIdentity(site))?.session;
      if (!session) { res.status(401).json({ error: "Sign in to continue." }); return; }
      await consumeSecurityBudget(securityKey("registration:api", session.userId), 120, 60);
      res.locals.actor = session.userId;
      res.locals.sessionId = session.sessionId;
      res.locals.context = context;
      next();
    });
  };
}
const mutation: RequestHandler = (req, res, next) => req.method === "GET" || req.method === "HEAD" ? next() : requireBrowserCsrf(req, res, next);
registrationApi.use(self, authenticated(false), mutation, json({ limit: "16kb" }));
registrationApi.use(queue, authenticated(true), mutation, json({ limit: "160kb" }));

registrationApi.get(self, async (_req, res) => {
  const row = await registrationService.read(res.locals.actor);
  res.json({ step: registrationStep(row), status: row?.status ?? "INTRODUCTION_REQUIRED", revision: row?.revision ?? 0,
    introductionCompletedAt: row?.introCompletedAt ?? null, submittedAt: row?.submittedAt ?? null,
    answers: row ? JSON.parse(row.answers) : {}, remarks: row?.remarks ?? null, eligibility: row?.eligibility ? JSON.parse(row.eligibility).status : null,
    confirmation: row?.emailStatus ?? null });
});
registrationApi.post(self + "/introduction", async (_req, res) => {
  const proof = await readJobsIntroCompletion();
  if (!proof) throw new NiceJobsError("Play the introduction or choose Skip to continue.");
  await registrationService.begin(res.locals.actor, proof);
  await clearJobsIntroCompletion();
  setResponseCookies(res, res.locals.context.outgoing);
  res.sendStatus(204);
});
for (const submit of [false, true]) {
  registrationApi[submit ? "post" : "patch"](self + "/application", async (req, res) => {
    const data = application.parse(req.body);
    res.json({ revision: await registrationService.save(res.locals.actor, data.revision, data.answers, data.consent, submit) });
  });
}
registrationApi.get(self + "/policies", async (_req, res) => {
  const row = await registrationService.read(res.locals.actor);
  if (!row?.submittedAt) throw new NiceJobsError("Submit your application to review the policy documents.");
  res.json({ documents: row.documents.map(({ userId: _owner, ...doc }) => doc) });
});
registrationApi.post(self + "/policies/review", async (req, res) => {
  const data = z.object({ revision, key: z.enum(["incentive", "participation"]), version: z.string().min(1).max(100) }).strict().parse(req.body);
  await registrationService.reviewDocument(res.locals.actor, data.key, data.version, data.revision);
  res.sendStatus(204);
});
registrationApi.post(self + "/policies/accept", async (req, res) => {
  const data = z.object({ revision, acceptedVersions: versions }).strict().parse(req.body);
  if (await registrationService.accept(res.locals.actor, data.revision, data.acceptedVersions, res.locals.sessionId)) {
    await registrationMail.processOne(res.locals.actor);
  }
  res.sendStatus(204);
});
registrationApi.get(queue, async (req, res) => {
  res.json(await registrationDirectory.list(res.locals.actor, directoryQuery.parse(req.query)));
});
const page = z.coerce.number().int().min(1).max(100000).default(1);
registrationApi.get(queue + "/policies", async (req, res) => {
  res.json(await registrationPolicies.list(res.locals.actor, page.parse(req.query.page)));
});
registrationApi.post(queue + "/policies", async (req, res) => {
  await registrationPolicies.update(res.locals.actor, req.body);
  res.sendStatus(204);
});
registrationApi.get(queue + "/:userId", async (req, res) => {
  res.json(await registrationDirectory.detail(res.locals.actor, id.parse(req.params.userId), page.parse(req.query.historyPage)));
});
registrationApi.post(queue + "/:userId/eligibility", async (req, res) => {
  const candidate = id.parse(req.params.userId);
  const data = z.object({ revision }).strict().parse(req.body);
  if (await registrationService.rerun(res.locals.actor, candidate, data.revision)) await registrationMail.processOne(candidate);
  res.sendStatus(204);
});
registrationApi.post(queue + "/:userId/decision", async (req, res) => {
  const candidate = id.parse(req.params.userId);
  const data = z.object({ revision, decision: z.enum(reviewDecisions), remarks: z.string().max(1000).default("") }).strict().parse(req.body);
  if (await registrationService.decide(res.locals.actor, candidate, data.revision, data.decision, data.remarks)) await registrationMail.processOne(candidate);
  res.sendStatus(204);
});
for (const admin of [false, true]) {
  registrationApi.post((admin ? queue + "/:userId" : self) + "/confirmation/retry", async (req, res) => {
    const candidate = admin ? id.parse(req.params.userId) : res.locals.actor;
    const payload = (admin ? z.object({ resendRevision: revision.optional() }).strict() : z.object({}).strict()).parse(req.body ?? {});
    const resendRevision = "resendRevision" in payload ? revision.parse(payload.resendRevision) : undefined;
    await consumeSecurityBudget(securityKey("registration:email-retry", candidate), 3, 3600);
    if (await registrationService.retryConfirmation(res.locals.actor, candidate, admin, resendRevision)) await registrationMail.processOne(candidate);
    res.sendStatus(204);
  });
}
const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof z.ZodError) { res.status(400).json({ error: "Check the application fields.", fields: err.issues.map(i => i.path.join(".")) }); return; }
  if (err instanceof AccessError) { res.status(403).json({ error: "This action is unavailable for your account." }); return; }
  if (err instanceof RateLimitError) { res.status(429).json({ error: err.message }); return; }
  if (err instanceof NiceJobsError) { res.status(409).json({ error: err.message }); return; }
  if (err?.code === "P2025") { res.status(404).json({ error: "Application unavailable." }); return; }
  if (["P2034", "P2002"].includes(err?.code)) { res.status(409).json({ error: "Application changed. Refresh and try again." }); return; }
  next(err);
};
registrationApi.use(errors);
