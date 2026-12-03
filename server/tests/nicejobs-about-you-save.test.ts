import { beforeEach, expect, it, vi } from "vitest";
import { acknowledgeWelcomeIntroduction, completeOpportunityEcosystemAction } from "@server/controllers/forms/ecosystem";
import { saveMonthlyEarningTargetAction } from "@server/controllers/forms/monthly-target";
import { completeInitialEarningPlanAction } from "@server/controllers/forms/initial-earning-plan";
import { journeyProfile, nextPlanningStep } from "@server/services/nicejobs/journey-profile";
import { aboutYouOptions, candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { saveAboutYou } from "@server/controllers/forms/about-you";
import { createContext, requests } from "@server/http/context";

const db = vi.hoisted(() => ({
  $transaction: vi.fn(), user: { findUnique: vi.fn() }, person: { updateMany: vi.fn() }, auditEvent: { create: vi.fn() }
}));
vi.mock("@server/models/db", () => ({ prisma: db }));
vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths: { signup: "/sites/jobs/signup", gateway: "/sites/jobs/gateway" } }) }));
vi.mock("@server/services/portals/session", () => ({ getPortalSession: async () => ({ userId: "user" }) }));
vi.mock("@server/services/portals/policy", () => ({ requirePortalAccess: async () => ({ divisionId: "career" }) }));
vi.mock("@server/services/security/rate-limit", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/security/rate-limit")>(), consumeSecurityBudget: vi.fn()
}));

const original = JSON.stringify({ developmentPinSignup: true });
beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((work, options) => {
    // The default interactive transaction deadline would expire on this slow request.
    if ((options?.timeout ?? 5000) <= 6000) throw Object.assign(new Error("Transaction expired"), { code: "P2028" });
    return work(db);
  });
  db.user.findUnique.mockResolvedValue({ status: "ACTIVE", personId: "person", person: { status: "ACTIVE", metadata: original } });
  db.person.updateMany.mockResolvedValue({ count: 1 });
});

const answers = { age: 24, education: "Graduate", location: "Kozhikode", minutes: 45, experience: "", consent: "accepted" };

it("remembers the tutorial acknowledgement per applicant and opens welcome on retry", async () => {
  let metadata = JSON.stringify({ identitySource: "SELF_REGISTRATION", developmentPinSignup: true });
  db.user.findUnique.mockImplementation(async () => ({ status: "ACTIVE", person: { id: "person", status: "ACTIVE", metadata } }));
  db.person.updateMany.mockImplementation(async input => {
    expect(input.where).toEqual({ id: "person", metadata });
    metadata = input.data.metadata;
    return { count: 1 };
  });
  expect((await candidateAboutYou.readOnboardingProgress("user")).introductionPending).toBe(true);
  for (let request = 0; request < 2; request++) {
    await expect(requests.run(createContext(new Headers()), acknowledgeWelcomeIntroduction)).rejects.toMatchObject({
      status: 303, location: "/sites/jobs/signup/complete"
    });
    expect((await candidateAboutYou.readOnboardingProgress("user")).introductionPending).toBe(false);
  }
  expect(JSON.parse(metadata)).toMatchObject({ developmentPinSignup: true, niceJobsOnboarding: { welcomeIntroductionAcknowledgedAt: expect.any(String) } });
  expect(db.person.updateMany).toHaveBeenCalledTimes(1);
});
it("reads existing application answers without carrying over their language preference", () => {
  const legacy = JSON.stringify({ niceJobsApplicant: { ...answers, language: "ml" } });
  expect(journeyProfile(legacy).applicant).toEqual(answers);
});

function submit(answer: string, mode = "ONBOARDING", reference?: string) {
  const form = new FormData();
  form.set("aboutYou", answer);
  form.set("mode", mode);
  if (reference) form.set("returnApplication", reference);
  if (mode === "ONBOARDING") for (const [key, value] of Object.entries(answers)) form.set(key, String(value));
  return requests.run(createContext(new Headers()), () => saveAboutYou({}, form));
}

it.each(aboutYouOptions)("saves %s, records the change and advances onboarding", async answer => {
  await expect(submit(answer)).rejects.toMatchObject({ status: 303, location: "/sites/jobs/signup/next" });
  expect(JSON.parse(db.person.updateMany.mock.calls[0][0].data.metadata)).toMatchObject({
    developmentPinSignup: true, niceJobsAboutYou: answer, niceJobsApplicant: answers, niceJobsApplicationConsentAt: expect.any(String)
  });
  expect(db.auditEvent.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    actorUserId: "user", actorPersonId: "person", organizationId: "career", action: "nicejobs.profile.about_you.updated"
  }) });
});

it("re-reads the saved profile after a write conflict and keeps concurrent changes", async () => {
  db.person.updateMany.mockRejectedValueOnce(Object.assign(new Error("write conflict"), { code: "P2034" }));
  const later = JSON.stringify({ developmentPinSignup: true, otherSetting: true });
  db.user.findUnique.mockResolvedValueOnce({ status: "ACTIVE", personId: "person", person: { status: "ACTIVE", metadata: original } })
    .mockResolvedValueOnce({ status: "ACTIVE", personId: "person", person: { status: "ACTIVE", metadata: later } });
  await expect(submit("OTHER", "PROFILE")).resolves.toEqual({ message: "Your profile has been updated." });
  expect(db.person.updateMany).toHaveBeenLastCalledWith({ where: { id: "person", metadata: later }, data: { metadata: JSON.stringify({ ...JSON.parse(later), niceJobsAboutYou: "OTHER" }) } });
  expect(db.auditEvent.create).toHaveBeenCalledTimes(1);
});

it("advances an already saved selection without duplicating its audit entry", async () => {
  db.user.findUnique.mockResolvedValue({ status: "ACTIVE", personId: "person", person: { status: "ACTIVE", metadata: JSON.stringify({ niceJobsAboutYou: "STUDENT", niceJobsApplicant: answers }) } });
  await expect(submit("STUDENT")).rejects.toMatchObject({ status: 303 });
  expect(db.person.updateMany).not.toHaveBeenCalled();
  expect(db.auditEvent.create).not.toHaveBeenCalled();
});

it("returns to the draft application after completing a missing profile", async () => {
  const reference = "c679d2f0-6d32-4461-83af-31dadefc732c";
  await expect(submit("OTHER", "ONBOARDING", reference)).rejects.toMatchObject({ location: "/sites/jobs/gateway?view=my-applications&reference=" + reference });
  await expect(submit("OTHER", "ONBOARDING", "https://example.invalid/")).rejects.toMatchObject({ location: "/sites/jobs/signup/next" });
});

it("takes a participant without an offer through personal planning and returns to Today", async () => {
  let metadata = JSON.stringify({niceJobsAboutYou:"STUDENT",niceJobsApplicant:answers});
  db.user.findUnique.mockImplementation(async()=>({status:"ACTIVE",personId:"person",timezone:"Asia/Kolkata",person:{status:"ACTIVE",metadata}}));
  db.person.updateMany.mockImplementation(async input=>{
    expect(input.where).toEqual({id:"person",metadata});
    metadata=input.data.metadata;
    return {count:1};
  });
  const request = <T>(action:()=>Promise<T>)=>requests.run(createContext(new Headers()),action);
  const personal = new FormData();
  personal.set("plan","personal");
  expect(nextPlanningStep(journeyProfile(metadata),null)?.path).toBe("next");
  await expect(request(()=>completeInitialEarningPlanAction(personal))).rejects.toMatchObject({location:"/sites/jobs/signup/next-stage"});
  await expect(request(completeOpportunityEcosystemAction)).rejects.toMatchObject({location:"/sites/jobs/signup/next-stage"});
  expect(nextPlanningStep(journeyProfile(metadata),null)?.path).toBe("next-stage");
  const target = new FormData();
  for (const [field,value] of Object.entries({mode:"ONBOARDING",monthlyTarget:"50000",reason:"Set aside money for my studies",minutes:"30"})) target.set(field,value);
  await expect(request(()=>saveMonthlyEarningTargetAction({},target))).rejects.toMatchObject({location:"/sites/jobs/signup/target-complete"});
  expect(nextPlanningStep(journeyProfile(metadata),50000)?.path).toBe("target-complete");
  await expect(request(()=>completeInitialEarningPlanAction(personal))).rejects.toMatchObject({location:"/sites/jobs/signup/plan-complete"});
  expect(journeyProfile(metadata)).toMatchObject({personalPlan:{version:1,target:50000,minutes:30,reason:"Set aside money for my studies"},initialPlanComplete:true,plan:null});
  expect(nextPlanningStep(journeyProfile(metadata),50000)).toBe(null);
  const saved=metadata;
  await expect(request(()=>completeInitialEarningPlanAction(personal))).rejects.toMatchObject({location:"/sites/jobs/signup/plan-complete"});
  expect(metadata).toBe(saved);
  expect(db.auditEvent.create.mock.calls.map(([input])=>input.data.action)).toEqual([
    "nicejobs.onboarding.opportunity_ecosystem.completed","nicejobs.onboarding.monthly_earning_target.completed","nicejobs.onboarding.initial_earning_plan.completed"
  ]);
});
