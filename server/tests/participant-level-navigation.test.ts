import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { applicationService } from "@server/services/nicejobs/applications";
import { ParticipantLevels } from "@server/views/app/nicejobs/participant-levels";
import { JourneyMonthlyPlan } from "@server/views/app/nicejobs/journey-monthly-plan";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

const readJourney = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/participant-journey-read", () => ({ readParticipantJourney: readJourney }));
vi.mock(import("@server/services/nicejobs/onboarding"), async importOriginal => {
  const original = await importOriginal();
  return { ...original, onboardingService: { ...original.onboardingService, detail: vi.fn().mockImplementation(
    async (_user: string, reference: string) => ({ reference, progress: [
      { id: "induction", title: "Induction", required: true, phase: "ORIENTATION", complete: true },
    ] }),
  ) } };
});

const base = "/sites/jobs/gateway";
const complete: ParticipantLevel = { id: "level-1", name: "Welcome", role: "Participant", description: "", status: "Completed" };
const aira: ParticipantLevel = { ...complete, id: "level-2", name: "AIRA", training: { reference: "aira-enrollment" } as ParticipantLevel["training"] };
const nidus: ParticipantLevel = { ...complete, id: "level-3", name: "Nidus", status: "Available", job: { id: "published-nidus" } as ParticipantLevel["job"] };
const future: ParticipantLevel = { ...complete, id: "level-4", name: "Future chapter", status: "Coming soon" };

async function page(levels: ParticipantLevel[], active: ParticipantLevel, selected?: ParticipantLevel) {
  readJourney.mockResolvedValue({ levels, active, assignments: [], error: false });
  const props = { base, userId: "learner", view: selected ? "level-details" : "journey-map", query: { level: selected?.id },
    context: { account: { journey: { applicant: {}, ecosystemComplete: true, preferences: { minutes: 30 }, initialPlanComplete: true }, target: 25000 },
      navigation: { data: null } },
  } as unknown as OverviewPageProps;
  return renderToStaticMarkup(await ParticipantLevels(props));
}

function destination(html: string, label: string) {
  const anchor = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].find(match => match[2].replace(/<[^>]+>/g, "").trim() === label);
  return anchor?.[1].match(/\bhref="([^"]*)"/)?.[1].replaceAll("&amp;", "&");
}

it("shows recorded zeros and offers target setup when monthly figures are unavailable", () => {
  const recorded = renderToStaticMarkup(JourneyMonthlyPlan({ base, target: "₹25,000", earnings: "₹0", admissions: 0 }));
  expect(recorded).toContain("<dd>₹0</dd>");
  expect(recorded).toContain("<dd>0</dd>");
  expect(recorded).not.toContain("unavailable");

  const missing = renderToStaticMarkup(JourneyMonthlyPlan({ base }));
  expect(missing).toContain("Verified earnings and admissions are unavailable");
  expect(destination(missing, "Set a target")).toBe(base + "?view=worker-profile&section=target");
  expect(destination(missing, "View earnings")).toBe(base + "?view=earnings-overview");
});

it("links an accepted role to its own materials in My Training", async () => {
  const reference = "advisor-application";
  const read = vi.spyOn(applicationService, "jobResources").mockResolvedValue([{reference, title: "Advisor",
    resources: [{id: "guide", kind: "link", category: "Training material", title: "Guide", url: "https://example.org/guide"}]}]);
  try {
    const offered = { ...nidus, application: { reference, status: "OFFER" } as ParticipantLevel["application"] };
    expect(destination(await page([offered], offered, offered), "View training resources")).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
    const accepted = { ...nidus, application: { reference, status: "OFFER_ACCEPTED" } as ParticipantLevel["application"] };
    expect(destination(await page([accepted], accepted, accepted), "View training resources")).toBe(base + "?view=training-resources#job-training-" + reference);
    expect(read).toHaveBeenCalledWith("learner", reference);
  } finally {
    read.mockRestore();
  }
});

const prerequisiteLevel: ParticipantLevel = {
  ...nidus, code: "JOB-DCM", status: "Locked", access: { ready: false, verified: 1, eligible: false },
  job: { id: "published-nidus", disclosure: { journey: { prerequisite: {
    sourceCode: "JOB-001", requireReadiness: true, verifiedAdmissions: 3,
  } } } } as ParticipantLevel["job"],
};

function requirementLinks(html: string, title: string) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(match => match[2].includes("<strong>" + title + "</strong>"))
    .map(match => match[1].match(/\bhref="([^"]*)"/)?.[1].replaceAll("&amp;", "&"));
}

it("shows the selected level’s checklist once and makes unfinished practical work the next step", async () => {
  const source: ParticipantLevel = { ...aira, code: "JOB-001", assignment: { id: "advisor-placement", total: 3, completed: 1 } };
  const html = await page([complete, source, prerequisiteLevel], source, prerequisiteLevel);
  const practical = base + "?view=level-details&level=level-2&assignmentId=advisor-placement#level-small-jobs";
  const admissions = base + "?view=admission-tracker&opportunity=advisor-placement";
  expect(requirementLinks(html, "Practical jobs or approved readiness")).toEqual([practical]);
  expect(requirementLinks(html, "Verified eligible admissions")).toEqual([admissions]);
  expect(destination(html, "Open practical jobs")).toBe(practical);
  expect(html).toContain("1 of 3");
});

it("recommends the remaining admissions after readiness is approved", async () => {
  const source = { ...aira, code: "JOB-001", assignment: { id: "advisor", completed: 3, total: 3 } };
  const locked = { ...prerequisiteLevel, access: { ready: true, verified: 2, eligible: false } };
  const html = await page([complete, source, locked], source, locked);
  expect(destination(html, "Open admission tracker")).toBe(base + "?view=admission-tracker&opportunity=advisor");
  expect(html).toContain("1 more verified admission");
  expect(html).toContain("2 of 3 verified");
});

it("keeps unknown prerequisite progress distinct from an unmet requirement", async () => {
  const source = { ...aira, code: "JOB-001", training: undefined, application: { reference: "app" } as ParticipantLevel["application"] };
  const locked = { ...prerequisiteLevel, access: null };
  const html = await page([complete, source, locked], source, locked);
  expect(destination(html, "Review application")).toBe(base + "?view=my-applications&reference=app");
  expect(html).toContain("Progress unavailable");
  expect(html).not.toContain("0 of 3 verified");
});

it("shows the application’s own next step when the prerequisite is still in recruitment", async () => {
  const source = { ...aira, code: "JOB-001", training: undefined, application: {
    reference: "invited", status: "ORIENTATION_INVITED", nextStep: "Complete role orientation",
  } as ParticipantLevel["application"] };
  const html = await page([complete, source, prerequisiteLevel], source, prerequisiteLevel);
  expect(html).toContain("Complete role orientation");
  expect(destination(html, "Review application")).toBe(base + "?view=my-applications&reference=invited");
});

it("points to other openings when every role is full", async () => {
  const full = { ...nidus, status: "Locked" as const, job: {
    roles: [{ id: "role", title: "Advisor", remaining: 0, minimumCompletedLevels: 1, completedLevels: 1 }],
  } as ParticipantLevel["job"] };
  const html = await page([complete, full], complete, full);
  expect(html).toContain("All places filled");
  expect(destination(html, "Explore other jobs")).toBe(base + "?view=opportunities");
});

it("opens the prerequisite application before assignment and the readiness record after enrollment", async () => {
  const source: ParticipantLevel = { ...aira, code: "JOB-001", training: undefined,
    application: { reference: "advisor-application" } as ParticipantLevel["application"] };
  const map = await page([complete, source, prerequisiteLevel], source);
  const application = base + "?view=my-applications&reference=advisor-application";
  expect(requirementLinks(map, "Practical jobs or approved readiness")).toEqual([application]);
  expect(requirementLinks(map, "Verified eligible admissions")).toEqual([application]);
  expect(map).toContain("Admission tracking opens when your assignment");
  const enrolled = { ...source, training: aira.training };
  const trainingMap = await page([complete, enrolled, prerequisiteLevel], enrolled);
  expect(requirementLinks(trainingMap, "Practical jobs or approved readiness")).toEqual([base + "?view=my-onboarding&reference=aira-enrollment"]);
});

it("identifies the current level and opens its assigned small training jobs", async () => {
  const assigned: ParticipantLevel = { ...aira, status: "Active", assignment: { id: "placement", total: 3, completed: 1 } };
  const map = await page([complete, assigned, future], assigned);
  expect(map).toContain("<h2>AIRA</h2>");
  expect(map).toContain("Level 2 · Active");
  expect(destination(map, "Open training jobs")).toBe(base + "?view=level-details&level=level-2&assignmentId=placement#level-small-jobs");
});

it("takes a participant from a completed chapter to the next actionable chapter in published order", async () => {
  const levels = [complete, aira, nidus, future];
  const orientation = await page(levels, nidus, complete);
  expect(destination(orientation, "Continue to Nidus")).toBe(base + "?view=level-details&level=level-3");
  const trained = await page(levels, nidus, aira);
  expect(destination(trained, "Continue to Nidus")).toBe(base + "?view=level-details&level=level-3");
  expect(destination(trained, "Review training")).toBe(base + "?view=my-onboarding&reference=aira-enrollment");
  expect(trained).toContain("mission-details&amp;reference=aira-enrollment&amp;activity=induction");
  expect(trained).not.toContain("Open current mission");
  expect(destination(await page(levels, nidus), "Continue journey")).toBe(base + "?view=opportunity-details&versionId=published-nidus");
});

it("preserves a current enrollment and never continues into a locked or future chapter", async () => {
  const enrolled: ParticipantLevel = { ...aira, status: "Active" };
  const locked: ParticipantLevel = { ...nidus, status: "Locked" };
  const levels = [complete, enrolled, locked, future];
  expect(destination(await page(levels, enrolled, complete), "Continue to AIRA")).toBe(base + "?view=level-details&level=level-2");
  expect(destination(await page(levels, enrolled, enrolled), "Open current mission")).toBe(base + "?view=mission-details&reference=aira-enrollment");
  const settled = [complete, aira, locked, future];
  expect(destination(await page(settled, aira, aira), "Return to journey map")).toBe(base + "?view=journey-map");
  const final: ParticipantLevel = { ...nidus, status: "Completed" };
  const finished = [complete, aira, final, future];
  expect(destination(await page(finished, final, final), "Return to journey map")).toBe(base + "?view=journey-map");
  const map = await page(finished, final);
  expect(destination(map, "Review Nidus")).toBe(base + "?view=level-details&level=level-3");
  expect(map).not.toContain("Continue journey");
});
