import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { lessonState, summarizeStudy } from "@server/services/nicejobs/lesson-progress";
import { applicationService } from "@server/services/nicejobs/applications";
import { ParticipantLevels } from "@server/views/app/nicejobs/participant-levels";
import { JourneyMonthlyPlan } from "@server/views/app/nicejobs/journey-monthly-plan";
import { JobLevelsHome } from "@server/views/app/nicejobs/job-levels-home";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async importOriginal => ({ ...await importOriginal<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));
const upcoming = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("@server/services/nicejobs/training-sessions", () => ({ trainingSessions: { upcoming } }));
const readJourney = vi.hoisted(() => vi.fn());
const assignedLessons = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/level-admissions", () => ({ levelAdmissions: { totals: async () => ({ admissions: 0, amount: 0n }) } }));
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { assigned: assignedLessons } }));
vi.mock("@server/view-actions/ssr-function", () => ({ saveAdvisorTraining: vi.fn() }));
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

async function page(levels: ParticipantLevel[], active: ParticipantLevel, selected?: ParticipantLevel, lesson?: string, tool?: string, sessionAfter?: string) {
  readJourney.mockResolvedValue({ levels, active, assignments: [], error: false });
  const props = { base, userId: "learner", realm: selected?.jobKey ? "jobs" : "corporate", view: selected ? "level-details" : "journey-map", query: { level: selected?.id, job: selected?.jobKey, lesson, tool, sessionAfter },
    context: { account: { journey: { applicant: {}, ecosystemComplete: true, preferences: { minutes: 30 }, initialPlanComplete: true }, target: 25000 },
      navigation: { data: null } },
  } as unknown as OverviewPageProps;
  return renderToStaticMarkup(await ParticipantLevels(props));
}

function destination(html: string, label: string) {
  const anchor = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].find(match => match[2].replace(/<[^>]+>/g, "").trim() === label);
  return anchor?.[1].match(/\bhref="([^"]*)"/)?.[1].replaceAll("&amp;", "&");
}

it("weights overall progress by published lesson count across levels", () => {
  const reading = { lastOpenedAt: new Date(), completedAt: new Date() };
  const first = { ...aira, learning: summarizeStudy([{ id: "intro", ...lessonState([], [], reading) }], undefined) };
  const second = { ...nidus, learning: summarizeStudy(["one", "two", "three"].map(id => ({ id, ...lessonState([], []) })), undefined) };
  const html = renderToStaticMarkup(JobLevelsHome({ base, levels: [first, second, future], active: second, error: false }));
  expect(html).toContain('aria-label="Overall lesson completion"');
  expect(html).toContain('aria-valuenow="25"');
  expect(html).toContain("1 of 4 across your levels");
});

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

it("keeps job details and lessons separate without requiring an application or offer", async () => {
  const jobKey = "CAMPUS/advisor";
  const level: ParticipantLevel = { ...nidus, jobKey, name: "Advisor", description: "Support new students",
    job: { ...nidus.job, roles: [{ id: "advisor", title: "Advisor", remaining: 1 }] } as ParticipantLevel["job"] };
  const material = vi.spyOn(applicationService, "jobResources").mockResolvedValue([{ reference: jobKey, jobKey, title: "Advisor",
    resources: [{ id: "handbook", kind: "link", title: "Role handbook", category: "Training material", url: "https://example.org/handbook" }] }]);
  assignedLessons.mockResolvedValue({ lessons: [{ id: "first-lesson", title: "Welcome briefing", practiceTasks: [{ id: "a", prompt: "Write a greeting" }],
    attempts: [{ id: "attempt", taskId: "a", taskNumber: 1, instructionsSnapshot: "Write a greeting", attempt: 1, status: "COMPLETE", response: "Hello", feedback: null }],
    resources: [{ kind: "text", title: "Introduction", value: "Start a conversation" }] }] });
  try {
    for (const application of [undefined, { status: "OFFER" } as ParticipantLevel["application"]]) {
      const current = { ...level, application };
      const before = assignedLessons.mock.calls.length;
      const details = await page([current], current, current, undefined, application ? "job-details" : undefined);
      expect(details).toContain("Support new students");
      expect(details).toContain('id="job-details"');
      expect(details).not.toMatch(/id="job-lessons"|Welcome briefing|Write a greeting/);
      expect(details).toMatch(/<a(?=[^>]*tool=job-details)(?=[^>]*aria-current="page")[^>]*>/);
      expect(assignedLessons).toHaveBeenCalledTimes(before);
      const job = base + "?view=level-details&job=CAMPUS%2Fadvisor";
      expect(destination(details, "Lessons")).toBe(job + "&tool=lessons");
      const html = await page([current], current, current, "first", application ? "lessons" : undefined);
      expect(html).not.toMatch(/Support new students|id="job-details"/);
      expect(html).toMatch(/<a(?=[^>]*tool=lessons)(?=[^>]*aria-current="page")[^>]*>/);
      expect(html).toContain('id="job-lessons"');
      expect(html).not.toMatch(/id="job-resources"|Practical training|#job-resources/);
      expect(destination(html, "Job Details")).toBe(job + "&tool=job-details");
      expect(destination(html, "Lessons")).toBe(job + "&tool=lessons");
      expect(destination(html, "My Leads")).toBe(base + "?view=level-details&job=CAMPUS%2Fadvisor&tool=level-leads");
      expect(destination(html, "Marketing Kit")).toBe(base + "?view=level-details&job=CAMPUS%2Fadvisor&tool=share-resources");
      expect(html.indexOf("Marketing Kit")).toBeLessThan(html.indexOf('id="job-lessons"'));
      expect(html).not.toMatch(/My Training|My Missions|view=missions|view=training-resources/);
      expect(destination(html, "Live Sessions")).toBe(base + "?view=level-details&job=CAMPUS%2Fadvisor&tool=live-sessions");
      expect(upcoming).not.toHaveBeenCalled();
      expect(html).not.toMatch(/id="level-live-sessions"|Join online/);
      expect(destination(html, "Start lessons")).toBeUndefined();
      expect(html).toMatch(/<details[^>]*id="lesson-first-lesson"[^>]*open/);
      const first = html.split('id="lesson-first-lesson"')[1].split("</details>")[0];
      expect(first).toContain("Start a conversation");
      expect(first).toContain("Write a greeting");
      expect(first).not.toContain("Role handbook");
      expect(html.match(/<details[^>]*id="lesson-/g)).toHaveLength(1);
      expect(html).not.toMatch(/Role handbook|role-guide|essentials|tool=practice|Full training record/i);
      expect(html).not.toMatch(/accept the job offer|Apply for this job|Review application/);
      expect(assignedLessons).toHaveBeenCalledWith("learner", undefined, { jobKey });
    }
    upcoming.mockClear();
    const locked = { ...level, status: "Locked" as const };
    const html = await page([locked], locked, locked, "first");
    expect(html).toContain("Complete the unlock requirements");
    expect(html).not.toMatch(/tool=live-sessions|tool=level-leads|tool=share-resources|id="job-tools"/);
    expect(html).not.toMatch(/Welcome briefing|Role handbook|lesson-role-guide|tool=practice/);
    expect(upcoming).not.toHaveBeenCalled();
    expect(assignedLessons).toHaveBeenCalledTimes(2);
    expect(material).not.toHaveBeenCalled();
  } finally {
    material.mockRestore();
  }
});

it("opens Live Sessions without loading a lesson and keeps navigation in the same job", async () => {
  const jobKey = "CAMPUS/advisor";
  const level = { ...nidus, jobKey, name: "Advisor" };
  const job = base + "?view=level-details&job=CAMPUS%2Fadvisor";
  const schedule = job + "&tool=live-sessions";
  const session = { title: "Advisor practice", startsAt: new Date("2030-01-15T08:30:00Z"), endsAt: new Date("2030-01-15T09:30:00Z"),
    division: { name: "Campus" }, joinUrl: "https://example.org/advisor", facilitator: "Mira", location: "Room 1" };
  const rows = Array.from({ length: 7 }, (_, i) => ({ ...session, id: "12345678-1234-4123-8123-12345678900" + i, title: session.title + " " + i }));
  upcoming.mockClear().mockResolvedValueOnce(rows).mockResolvedValueOnce(rows.slice(6));
  assignedLessons.mockClear();
  const html = await page([level], level, level, "first", "live-sessions");
  expect(upcoming).toHaveBeenCalledWith("learner", 7, { key: jobKey, versionId: "published-nidus" }, undefined);
  expect(html).toContain("Advisor practice 0");
  expect(html).toContain("Room 1");
  expect(html).toContain("Mira");
  expect(html).toContain('href="https://example.org/advisor"');
  expect(html).not.toMatch(/Advisor practice 6|id="job-lessons"|Start lessons/);
  expect(html).toMatch(/<a(?=[^>]*tool=live-sessions)(?=[^>]*aria-current="page")[^>]*>/);
  expect(destination(html, "Job Details")).toBe(job + "&tool=job-details");
  expect(destination(html, "Lessons")).toBe(job + "&tool=lessons");
  expect(destination(html, "My Leads")).toBe(job + "&tool=level-leads");
  expect(destination(html, "Marketing Kit")).toBe(job + "&tool=share-resources");
  expect(destination(html, "Later sessions")).toBe(schedule + "&sessionAfter=" + rows[5].id);
  const later = await page([level], level, level, undefined, "live-sessions", rows[5].id);
  expect(upcoming).toHaveBeenLastCalledWith("learner", 7, { key: jobKey, versionId: "published-nidus" }, rows[5].id);
  expect(later).toContain("Advisor practice 6");
  expect(destination(later, "First sessions")).toBe(schedule);
  expect(later).not.toContain("Later sessions");
  expect(assignedLessons).not.toHaveBeenCalled();
});

it("keeps empty and locked schedules separate and hides meeting links", async () => {
  const level = { ...nidus, jobKey: "CAMPUS/tutor", name: "Tutor" };
  const empty = await page([level], level, level, undefined, "live-sessions");
  expect(empty).toContain("No upcoming sessions");
  upcoming.mockClear();
  for (const status of ["Locked", "Coming soon"] as const) {
    const locked = { ...level, status };
    const html = await page([locked], locked, locked, undefined, "live-sessions");
    expect(html).toContain("Unlock this level");
    expect(html).not.toMatch(/Join online|No upcoming sessions|id="job-tools"/);
  }
  expect(upcoming).not.toHaveBeenCalled();
});

it("keeps an empty job usable without inventing a lesson for old practice links or assigned work", async () => {
  const level = { ...nidus, code: "JOB-DCM", jobKey: "JOB-DCM/mentor", training: aira.training,
    assignment: { id: "placement", total: 2, completed: 0 } };
  assignedLessons.mockResolvedValue({ lessons: [] });
  const html = await page([level], level, level, "role-guide", "practice");
  expect(html).toContain("No lessons have been published for this job yet.");
  expect(html).not.toMatch(/Start lessons|Review job lessons|role-guide|Essentials|Induction|Full training record|Practice Scripts|#level-small-jobs/);
  expect(destination(html, "My Leads")).toContain("tool=level-leads");
  expect(destination(html, "Marketing Kit")).toContain("tool=share-resources");
  const locked = { ...level, status: "Locked" as const };
  expect(await page([locked], locked, locked, "role-guide", "practice")).toContain("Complete the unlock requirements");
});

it("keeps practice prompts and resources inside the lesson that owns them", async () => {
  const level = { ...nidus, jobKey: "JOB-DCM/mentor" };
  assignedLessons.mockResolvedValue({ lessons: [
    { id: "intro", title: "First call", practiceTasks: [{ id: "a", prompt: "Introduce yourself." }, { id: "b", prompt: "Ask a question." }], attempts: [], resources: [] },
    { id: "follow-up", title: "Next steps", practiceTasks: [], attempts: [], resources: [{ kind: "text", title: "Checklist", value: "Confirm a date." }] },
  ] });
  const html = await page([level], level, level, "follow-up");
  const intro = html.split('id="lesson-intro"')[1].split("</details>")[0];
  const followUp = html.split('id="lesson-follow-up"')[1].split("</details>")[0];
  expect(intro).toContain("Practice tasks");
  expect(intro).toContain("Introduce yourself.</p>");
  expect(intro).toContain("Ask a question.</p>");
  expect(intro.match(/name="response"/g)).toHaveLength(2);
  expect(intro).toContain('name="taskId" value="a"');
  expect(intro).toContain('name="taskId" value="b"');
  expect(intro.match(/Submit for review/g)).toHaveLength(2);
  expect(intro).not.toContain("Checklist");
  expect(followUp).toContain("Confirm a date.");
  expect(followUp).not.toMatch(/Introduce yourself|name="response"/);
});

it("keeps the answered tasks and feedback with a revision after edits or removal", async () => {
  const level = { ...nidus, jobKey: "CAMPUS/advisor" };
  const attempt = { id: "attempt", taskId: "greet", taskNumber: 1, attempt: 1, status: "REVISION", instructionsSnapshot: "Draft a greeting.",
    response: "Good morning!", feedback: "Include your name." };
  for (const instructions of ["Explain the admission process.", ""]) {
    assignedLessons.mockResolvedValue({ lessons: [{ id: "lesson", title: "First call", practiceTasks: instructions ? [{ id: "greet", prompt: instructions }] : [],
      attempts: [attempt], resources: [{ kind: "text", title: "Guide", value: "First call checklist" }] }] });
    const html = await page([level], level, level, "first");
    expect(html).toContain("Revision requested");
    expect(html).toContain("Draft a greeting.");
    expect(html).toContain("Good morning!");
    expect(html).toContain("Include your name.");
    expect(html).toContain("Submit revision");
    expect(html).toContain('name="taskId" value="greet"');
    expect(html.includes("View updated task")).toBe(Boolean(instructions));
  }
});

it("shows independent feedback, revisions, and progress for tasks in the same lesson", async () => {
  const level = { ...nidus, jobKey: "CAMPUS/advisor" };
  assignedLessons.mockResolvedValue({ lessons: [{ id: "intro", title: "First call", resources: [],
    practiceTasks: [{ id: "a", prompt: "Introduce yourself." }, { id: "b", prompt: "Ask a question." }, { id: "c", prompt: "Close the call." }],
    attempts: [
      { id: "r1", taskId: "a", taskNumber: 1, instructionsSnapshot: "Introduce yourself.", attempt: 1, status: "COMPLETE", response: "Hello!", feedback: "Clear greeting." },
      { id: "r2", taskId: "b", taskNumber: 2, instructionsSnapshot: "Ask a question.", attempt: 1, status: "REVISION", response: "Any thoughts?", feedback: "Ask about a goal." },
      { id: "r3", taskId: "c", taskNumber: 3, instructionsSnapshot: "Close the call.", attempt: 1, status: "SUBMITTED", response: "Goodbye!" },
    ] }] });
  const html = await page([level], level, level, "first");
  expect(html).toContain("1 of 3 tasks complete");
  expect(html).toContain("Awaiting review");
  expect(html).toContain("Clear greeting.");
  expect(html).toContain("Ask about a goal.");
  expect(html.match(/name="response"/g)).toHaveLength(1);
  expect(html).toContain('name="taskId" value="b"');
  expect(html).toContain('name="attempt" value="2"');
  expect(html).toContain("Submit revision");
});

it("offers the right file picker per task and keeps the original format on a requested revision", async () => {
  const level = { ...nidus, jobKey: "CAMPUS/advisor" };
  const practiceTasks = ["text", "image", "audio", "video", "document", "text"].map((submissionType, index) =>
    ({ id: String(index), prompt: "Practice " + index, submissionTypes: [submissionType] }));
  assignedLessons.mockResolvedValue({ lessons: [{ id: "work", title: "Show your work", practiceTasks, resources: [], attempts: [
    { id: "submission", taskId: "5", taskNumber: 6, instructionsSnapshot: "Practice 5", submittedTypes: ["image"], allowedTypesSnapshot: ["image"],
      response: "", files: [{ fileId: "file", filename: "example.png", mime: "image/png" }], status: "REVISION", attempt: 1, feedback: "Improve the contrast." },
  ] }] });
  const html = await page([level], level, level, "first");
  expect(html.match(/name="response"/g)).toHaveLength(1);
  const inputs = html.match(/<input[^>]+type="file"[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(5);
  expect(inputs.every(input => input.includes("multiple"))).toBe(true);
  expect(html).toContain("Select multiple files at once or add them in batches");
  expect(html).toContain("250 MB per file");
  expect(html).not.toContain("250 MB total");
  expect(html).not.toContain("One file per format");
  for (const accept of [".jpg,.jpeg,.png,.webp", ".mp3,.wav,.m4a", ".mp4,.webm", ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"]) expect(html).toContain('accept="' + accept + '"');
  expect(html).toContain("Upload image for task 6");
  expect(html).toContain("Improve the contrast.");
  expect(html).toContain("file?practiceAttempt=submission");
});
it("offers only the task’s allowed formats and keeps the original choices when revising", async () => {
  const level = { ...nidus, jobKey: "CAMPUS/advisor" };
  const practiceTasks = [
    { id: "a", prompt: "Introduce yourself.", submissionTypes: ["text", "audio", "video"] },
    { id: "b", prompt: "Present the plan.", submissionTypes: ["document"] },
    { id: "c", prompt: "Read the script.", submissionTypes: ["text"] },
  ];
  assignedLessons.mockResolvedValue({ lessons: [{ id: "work", title: "Show your work", resources: [], practiceTasks, attempts: [
    { id: "attempt", taskId: "c", taskNumber: 3, instructionsSnapshot: "Read the script.", submittedTypes: ["image", "audio"],
      allowedTypesSnapshot: ["image", "audio"], response: "", files: [
        { fileId: "audio", filename: "clip.mp3", mime: "audio/mpeg" }, { fileId: "photo", filename: "notes.png", mime: "image/png" },
        { fileId: "another-photo", filename: "notes.png", mime: "image/png" }],
      status: "REVISION", attempt: 1, feedback: "Try once more." },
  ] }] });
  const html = await page([level], level, level, "first");
  expect(html).not.toContain('type="radio"');
  const inputs = html.match(/<input[^>]+type="file"[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(5);
  expect(inputs.every(input => input.includes("multiple"))).toBe(true);
  expect(html).toContain("Select multiple files at once or add them in batches");
  expect(html).toContain("250 MB per file");
  expect(html).not.toContain("250 MB total");
  expect(html).not.toContain("One file per format");
  expect(html).toContain("Upload audio for task 1");
  expect(html).toContain("Upload video for task 1");
  expect(html).not.toContain("Upload image for task 1");
  expect(html).toContain("Write a response, attach files, or do both.");
  expect(html).toContain("Attach one or more of the allowed formats.");
  expect(html).toContain("Upload image for task 3");
  expect(html).toContain("audio?practiceAttempt=attempt");
  expect(html).toContain("photo?practiceAttempt=attempt");
  expect(html).toContain("another-photo?practiceAttempt=attempt");
  expect(html.match(/Download notes.png/g)).toHaveLength(2);
  expect(html.match(/Submit revision/g)).toHaveLength(1);
  expect(html.match(/Submit for review/g)).toHaveLength(2);
  expect(html).toContain("Upload document for task 2");
  expect(html).toContain("PDF, Word, Excel or PowerPoint");
  expect(html).toContain("Upload audio for task 3");
  expect(html).toContain("View updated task");
  expect(html.match(/name="response"/g)).toHaveLength(1);
});

it("links an accepted role to its own materials in My Training", async () => {
  const reference = "advisor-application";
  const read = vi.spyOn(applicationService, "jobResources").mockResolvedValue([{reference, jobKey: "CAMPUS/advisor", title: "Advisor",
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

it("keeps job tools available before the first lesson, during study and after a missed deadline", async () => {
  const jobKey = "CAMPUS/advisor";
  const rows = ["intro", "pitch"].map(id => ({ id, ...lessonState([], []) }));
  const upcoming = { ...nidus, jobKey, learning: summarizeStudy(rows, 2) };
  const outline = [{ id: "intro", title: "Welcome", jobKey }, { id: "pitch", title: "Your first pitch", jobKey }];
  assignedLessons.mockResolvedValueOnce({ learning: upcoming.learning, lessons: [], outline });
  const start = await page([upcoming], upcoming, upcoming, undefined, "lessons");
  expect(start).not.toMatch(/Go to lessons|Start first lesson|Start lessons|Mark complete/);
  expect(start).toContain("2-day timer");
  expect(start).toContain('id="lesson-intro"');
  expect(start).toContain("Your first pitch");
  expect(start).toContain("Complete lesson 1 to unlock");
  expect(start).not.toContain("Say hello.");
  const deadline = { attempt: 1, startedAt: new Date("2026-10-01"), deadlineAt: new Date("2026-10-03") };
  const active = { ...upcoming, learning: summarizeStudy(rows, 2, deadline, deadline.startedAt) };
  assignedLessons.mockResolvedValueOnce({ learning: active.learning, lessons: [{ id: "intro", title: "Welcome", jobKey,
    resources: [{ kind: "text", title: "Introduction", value: "Say hello." }], progress: [], attempts: [], practiceTasks: [] }] });
  const details = await page([active], active, active);
  expect(destination(details, "Resume lesson")).toContain("&tool=lessons&lesson=intro#lesson-intro");
  expect(details).not.toMatch(/id="job-lessons"|Mark complete/);
  const reading = await page([active], active, active, "first");
  expect(reading).toContain("Mark complete");
  expect(reading).toContain("Finish by");
  const expired = { ...upcoming, learning: summarizeStudy(rows, 2, deadline, deadline.deadlineAt) };
  assignedLessons.mockResolvedValueOnce({ learning: expired.learning, lessons: [], outline });
  const reset = await page([expired], expired, expired, "intro");
  expect(reset).toContain("Open lesson one to start again");
  expect(reset).toContain('id="lesson-intro"');
  expect(reset).toContain('id="lesson-pitch"');
  expect(reset).not.toMatch(/Go to lessons|Mark complete|Say hello/);
  for (const view of [start, reading, reset]) {
    expect(destination(view, "My Leads")).toContain("tool=level-leads");
    expect(destination(view, "Marketing Kit")).toContain("tool=share-resources");
  }
});

it("explains an earlier lesson lock and links to the correct job without exposing restricted tools", async () => {
  const first = { ...aira, jobKey: "CAMPUS/advisor", status: "Active" as const,
    learning: summarizeStudy([{ id: "intro", ...lessonState([], []) }], 2) };
  const second = { ...nidus, jobKey: "CAMPUS/tutor", status: "Locked" as const, blockedBy: first.jobKey };
  const html = await page([first, second], first, second);
  expect(html).toContain("0 of 1 complete");
  expect(destination(html, "Open AIRA")).toContain("job=CAMPUS%2Fadvisor&tool=lessons");
  expect(html).not.toMatch(/tool=level-leads|tool=share-resources|Mark complete/);
});

it("keeps a locked title visible without opening it from a deep link", async () => {
  const jobKey = "CAMPUS/advisor";
  const outline = ["intro", "pitch", "last"].map(id => ({ jobKey, id, title: "Learn " + id }));
  const current = { ...nidus, jobKey, learning: summarizeStudy(outline.map(row => ({ ...row, ...lessonState([], []) })), undefined) };
  assignedLessons.mockResolvedValueOnce({ learning: current.learning, outline, lessons: [
    { ...outline[0], attempts: [], practiceTasks: [], resources: [] },
  ] });
  const html = await page([current], current, current, "pitch");
  expect(html).toContain("Learn pitch");
  expect(html).toContain("Learn last");
  expect(html).toContain("Complete lesson 1 to unlock");
  expect(html).toContain("Complete lesson 2 to unlock");
  expect(html).not.toMatch(/lesson=pitch|lesson=last|<details[^>]+id="lesson-pitch"/);
});

it("shows every job lesson and links to the next unlocked lesson across pages", async () => {
  const jobKey = "CAMPUS/advisor";
  const outline = Array.from({ length: 15 }, (_, i) => ({ id: "row-" + i, title: "Lesson title " + i, jobKey }));
  const current = { ...nidus, jobKey, learning: summarizeStudy(outline.map((row, i) => ({ ...row,
    ...lessonState([], [], i < 14 ? { lastOpenedAt: new Date(), completedAt: new Date() } : undefined) })), undefined) };
  assignedLessons.mockResolvedValueOnce({ learning: current.learning, outline, next: "row-11",
    lessons: outline.slice(0, 12).map(row => ({ ...row, attempts: [], practiceTasks: [], resources: [] })) });
  const html = await page([current], current, current, undefined, "lessons");
  expect(html).not.toMatch(/More lessons|Go to lessons/);
  expect(html.match(/id="lesson-row-/g)).toHaveLength(15);
  expect(destination(html, "Lesson title 14")).toContain("&lesson=row-14&lessonAfter=row-11#lesson-row-14");
});
