import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationWorkspace } from "@server/views/app/nicejobs/application-workspace";
import { AccessError } from "@server/services/authorization/engine";

const data = vi.hoisted(() => ({
  recruitment: vi.fn(), jobResources: async () => [], navigation: vi.fn(), opportunities: vi.fn(), applicationForPosting: vi.fn(), list: vi.fn(), detail: vi.fn(), options: vi.fn(), preOffer: vi.fn(),
}));
vi.mock("@server/services/nicejobs/applications", () => ({ applicationService: data }));
vi.mock("@server/services/nicejobs/participant-dashboard", () => ({ dashboardRead: vi.fn() }));
vi.mock("@server/services/nicejobs/onboarding", () => ({
  onboardingService: { navigation: async () => ({ own: false, reviews: false, manage: false }) },
}));
vi.mock("@server/services/nicejobs/pre-offer", () => ({ preOfferService: { detail: data.preOffer } }));
vi.mock("@server/services/nicejobs/recruitment", () => ({ recruitmentService: { detail: async () => data.recruitment() ?? ({ interviewRequired: false }) } }));
vi.mock("@server/views/app/nicejobs/recruitment-workspace", () => ({ RecruitmentWorkspace: () => "Interview records" }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn() }));

const base = "/sites/jobs/gateway";
const row = {
  title: "Programme coordinator", applicationId: "NJ-001", reference: "record", company: "Test employer",
  division: "Operations", submittedAt: new Date("2026-12-01T23:30:00Z"), nextStep: "Application under review",
  status: "SUBMITTED", eligibilityStatus: "PENDING", screeningStatus: "PENDING",
};
function record(status: string, canEdit: boolean) {
  return { ...row, status, canEdit, applicant: { education: "Graduate" }, candidateName: "Test applicant",
    management: null, revision: 1, answers: { interest: "Saved response" }, appeals: [], canWithdraw: true,
    form: { fields: [{ key: "interest", label: "Your interest", type: "TEXT", required: true }] },
  };
}
async function render(query: Record<string, string>) {
  return renderToStaticMarkup(await ApplicationWorkspace({ userId: "applicant", base, realm: "jobs", query }));
}

describe("applicant screens", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    data.navigation.mockResolvedValue({ own: true });
    data.preOffer.mockResolvedValue(null);
    data.list.mockResolvedValue({ records: [], nextCursor: null });
    data.opportunities.mockResolvedValue({ records: [], nextCursor: null });
  });
  it("redirects an applicant from a role link to their own record even when the posting is full", async () => {
    data.applicationForPosting.mockResolvedValue({ reference: "my-record" });
    await expect(render({ view: "apply", versionId: "job", postingRoleId: "advisor", search: "coordinator" }))
      .rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/gateway?view=my-applications&reference=my-record;") });
    expect(data.applicationForPosting).toHaveBeenCalledWith("applicant", "job", "advisor");
    expect(data.opportunities).not.toHaveBeenCalled();
  });
  it("keeps the selected job version and search on the start-application route", async () => {
    data.opportunities.mockResolvedValue({ records: [{ id: "job", title: row.title, company: row.company,
      engagement: "EMPLOYEE", areas: [{ divisionId: "area", division: { name: row.division } }] }], nextCursor: "more" });
    const html = await render({ view: "apply", versionId: "job", search: "coordinator" });
    expect(data.opportunities).toHaveBeenCalledWith("applicant", expect.objectContaining({ versionId: "job", search: "coordinator" }));
    expect(html).toMatch(/<h1>Programme coordinator<\/h1>/);
    expect(html).toContain('href="/sites/jobs/gateway?view=apply&amp;search=coordinator"');
    expect(html).toContain('name="versionId" value="job"');
    expect(html).toContain("Start application");
    expect(html).toContain("Next page");
  });
  it("uses the selected job and sole division when starting a draft and explains locked roles", async () => {
    const job = { id: "job", title: row.title, company: row.company, engagement: "FULL_TIME",
      areas: [{ divisionId: "ops", division: { name: "Operations" } }],
      roles: [{ id: "assistant", title: "Assistant", minimumCompletedLevels: 2, completedLevels: 2, remaining: 3 }] };
    data.opportunities.mockResolvedValue({ records: [job], nextCursor: null });
    const page = await render({ view: "apply", versionId: "job", postingRoleId: "assistant" });
    expect(page).toContain('name="postingRoleId" value="assistant"');
    expect(page).toContain('name="divisionId" value="ops"');
    expect(page).toContain("Opportunity terms");
    expect(page).toContain("Start application");
    data.opportunities.mockResolvedValue({ records: [{ ...job, roles: [{ ...job.roles[0], completedLevels: 1 }] }], nextCursor: null });
    const locked = await render({ view: "apply", versionId: "job" });
    expect(locked).toContain("Requires 2 completed levels");
    expect(locked).toContain("View my journey");
    expect(locked).not.toContain('name="operation" value="CREATE"');
  });
  it("opens a posting from the searchable directory with its filter and page context", async () => {
    data.opportunities.mockResolvedValue({ records: [{ id: "job", title: row.title, engagement: "PART_TIME",
      company: row.company, areas: [] }], nextCursor: null });
    const page = await render({ view: "apply", search: "coordinator", cursor: "page2" });
    expect(page).toContain('aria-label="Find available jobs"');
    expect(page).toContain("/gateway?view=level-details&amp;versionId=job&amp;search=coordinator&amp;cursor=page2");
    expect(page).toContain("search=coordinator");
    expect(page).not.toContain('name="operation" value="CREATE"');
  });
  it("shows the job title as the record link and retains filters and cursor", async () => {
    data.list.mockResolvedValue({ records: [row], nextCursor: null });
    const html = await render({ view: "my-applications", status: "SUBMITTED", cursor: "page2" });
    expect(html).toMatch(/<h3><a[^>]+>Programme coordinator<\/a><\/h3>/);
    expect(html).toContain("reference=record&amp;cursor=page2");
    expect(html).toContain("status=SUBMITTED");
    expect(html).toContain("NJ-001");
  });
  it("puts the editable draft before the timeline and restores saved answers", async () => {
    data.detail.mockResolvedValue(record("DRAFT", true));
    const html = await render({ view: "my-applications", reference: "record" });
    expect(html).toContain("Saved response");
    expect(html).toContain("Save draft");
    expect(html.indexOf("Application questions")).toBeLessThan(html.indexOf("Application timeline"));
    expect(html).toContain("Withdraw application");
  });
  it("leads with the next step and timeline on a submitted record", async () => {
    data.detail.mockResolvedValue(record("SUBMITTED", false));
    const html = await render({ view: "my-applications", reference: "record", status: "SUBMITTED", cursor: "page2" });
    expect(html).toMatch(/<h1>Programme coordinator<\/h1>/);
    expect(html).toContain("Current status");
    expect(html).toContain("Your next step");
    expect(html).toContain("Your application is with the hiring team. Wait for their review.");
    expect(html.indexOf("Your next step")).toBeLessThan(html.indexOf("Your application journey"));
    expect(html.indexOf("Your application journey")).toBeLessThan(html.indexOf("Withdraw application"));
    expect(html).toContain("status=SUBMITTED&amp;cursor=page2");
    expect(html).not.toContain("Save draft");
  });
  it("shows the specific terms and an explicit joining choice on eligible postings", async () => {
    data.detail.mockResolvedValue(record("SUBMITTED", false));
    data.recruitment.mockReturnValue({ interviewRequired: false, joiningTerms: { digest: "abc",
      values: { jobTitle: row.title, compensation: "INR 500 per task", terms: "Choose your working days." } } });
    const html = await render({ view: "my-applications", reference: "record" });
    expect(html).toContain("Join automatically");
    expect(html).toContain("INR 500 per task");
    expect(html).toContain("Choose your working days.");
    expect(html).toContain('name="agreeJoiningTerms"');
    expect(html).toContain('name="termsDigest" value="abc"');
    expect(html).toContain("Enable automatic joining");
  });
  it("explains an archived invitation and offers a way back to open jobs", async () => {
    data.detail.mockResolvedValue({ ...record("ORIENTATION_INVITED", false), jobArchived: true, guided: true });
    const html = await render({ view: "my-applications", reference: "record" });
    expect(html).toContain("Job archived");
    expect(html).toContain("Last application stage");
    expect(html).toContain("Browse open jobs");
    expect(html).not.toContain("This job is closed to submissions");
    expect(html).not.toContain("Enable automatic joining");
  });
  it("links a joined applicant directly to their assignment", async () => {
    data.detail.mockResolvedValue({ ...record("OFFER_ACCEPTED", false), jobAssigned: true });
    const html = await render({ view: "my-applications", reference: "record" });
    expect(html).toContain("You’ve joined this job");
    expect(html).toContain("view=job-space&amp;reference=record");
  });
  it("explains a closed application and identifies an outstanding appeal", async () => {
    const detail = record("CLOSED", false);
    const query = { view: "my-applications", reference: "record" };
    data.detail.mockResolvedValue(detail);
    expect(await render(query)).toContain("This application is closed. No further action is required.");
    data.detail.mockResolvedValue({ ...detail, appeals: [
      { action: "APPEAL", revision: 2, createdAt: new Date("2026-12-02"), internalReason: "Review requested" },
    ] });
    expect(await render(query)).toContain("Your review request is with the hiring team. Wait for their response.");
  });
  it("opens the invited applicant’s current task ahead of the timeline and keeps old notification links usable", async () => {
    data.detail.mockResolvedValue({ ...record("ORIENTATION_INVITED", true), guided: true, submittedAt: null,
      eligibilityStatus: "NOT_CONFIGURED", screeningStatus: "NOT_CONFIGURED" });
    const orientation = { revision: 1, fingerprint: "fixture", passed: false, accepted: false, actionable: true,
      form: { fields: [{key: "consent", type: "BOOLEAN", label: "Would you ask for consent?", required: true}] }, policies: [], videoUrl: "/orientation.mp4", videoTitle: "Role introduction",
      videoVersion: "1", attempts: 0, maxAttempts: 3 };
    data.preOffer.mockResolvedValue(orientation);
    const query = { view: "my-applications", reference: "record" };
    const invited = await render(query);
    expect(invited).toContain("Watch the role video, then answer the orientation questions.");
    expect(invited).toContain('<section id="application-orientation" tabindex="-1"');
    expect(invited).toContain('aria-label="Orientation progress"');
    expect(invited).toContain("Continue to questions");
    expect(invited).toContain("Watch to the end to unlock the questions.");
    expect(invited).toMatch(/<div hidden=""><form[^]*?Orientation questions[^]*?role="radiogroup"/);
    expect(invited).toContain("Submit orientation check");
    expect(invited.indexOf("<video")).toBeLessThan(invited.indexOf("Application details"));
    expect(invited.indexOf("<video")).toBeLessThan(invited.indexOf("Application timeline"));
    expect(invited.indexOf("<strong>Role orientation</strong>")).toBeLessThan(invited.indexOf("<strong>Detailed application</strong>"));
    expect(invited).not.toContain("Go to orientation");
    expect(invited).not.toContain("<dt>Eligibility</dt>");
    data.preOffer.mockResolvedValue({ ...orientation, attempts: 3 });
    const exhausted = await render(query);
    expect(exhausted).toContain("used all 3 attempts");
    expect(exhausted).not.toContain("Continue to questions");
    data.preOffer.mockResolvedValue({ ...orientation, passed: true, accepted: false });
    const policies = await render(query);
    expect(policies).toContain("Read and acknowledge the role policies.");
    expect(policies).toContain("Agree to policies");
    expect(policies).not.toContain("Submit orientation check");
    data.preOffer.mockResolvedValue({ ...orientation, passed: true, accepted: true });
    const acknowledged = await render(query);
    expect(acknowledged).toContain('<section id="application-questions" tabindex="-1"');
    expect(acknowledged).toContain('id="application-orientation" tabindex="-1"');
    expect(acknowledged).toContain("Replay orientation video");
  });
  it("distinguishes a first-time empty list from an unsuccessful search", async () => {
    expect(await render({ view: "my-applications" })).toContain("No applications yet");
    const html = await render({ view: "my-applications", search: "unknown-id" });
    expect(html).toContain("No matching results");
    expect(html).toContain("Clear filters");
  });
  it("offers a safe return when an application is inaccessible", async () => {
    data.detail.mockRejectedValue(new AccessError("Unavailable"));
    const html = await render({ view: "my-applications", reference: "unavailable" });
    expect(html).toContain("Return to Today");
    expect(html).not.toContain("Withdraw application");
  });
});

it("keeps the admin's filters and result page when opening an application without repeating sidebar navigation", async () => {
  data.navigation.mockResolvedValue({ manage: true, templates: true });
  data.options.mockResolvedValue({ company: { id: "company", name: "Test employer" }, divisions: [{ id: "ops", name: "Operations" }], versions: [] });
  data.list.mockResolvedValue({ records: [{ ...row, candidate: "Test applicant" }], nextCursor: "page3" });
  const html = renderToStaticMarkup(await ApplicationWorkspace({ userId: "admin", realm: "jobs", base: "/admin",
    query: { view: "applications", control: "boss", companyId: "company", divisionId: "ops", status: "SUBMITTED", cursor: "page2" } }));
  expect(data.list).toHaveBeenCalledWith("admin", false, expect.objectContaining({ divisionId: "ops", status: "SUBMITTED", after: "page2" }), true);
  const urls = Array.from(html.matchAll(/href="([^"]+)"/g), match => new URL(match[1].replaceAll("&amp;", "&"), "http://test"));
  const recordLink = urls.find(url => url.searchParams.get("reference") === "record");
  expect(recordLink?.searchParams.get("cursor")).toBe("page2");
  expect(recordLink?.searchParams.get("status")).toBe("SUBMITTED");
  expect(urls.some(url => url.searchParams.get("cursor") === "page3")).toBe(true);
  expect(urls.some(url => url.search === "?view=applications&companyId=company")).toBe(true);
  expect(html).not.toContain("Related pages");
  expect(urls.some(url => url.searchParams.get("view") === "templates")).toBe(false);
  expect(html).toContain("Next to act · Application reviewer");
  expect(html).toContain("View application for Test applicant, Programme coordinator");
  expect(html).not.toContain("Assigned training reviews");
});

it("leads the admin detail with the candidate and stage, preserves review evidence and restores the filtered list", async () => {
  data.navigation.mockResolvedValue({ manage: true, templates: true });
  data.preOffer.mockResolvedValue({ passed: false, accepted: false });
  data.detail.mockResolvedValue({ ...record("ORIENTATION_INVITED", true), submittedAt: null,
    management: { version: 1, permissions: {}, nextRevision: 2, history: [{ id: "event", actor: "Reviewer",
      action: "START", previousState: "DRAFT", nextState: "ORIENTATION_INVITED", createdAt: row.submittedAt, eventId: "receipt", evidence: '{"verified":true}' }] } });
  const html = await render({ view: "applications", reference: "record", control: "boss", status: "ORIENTATION_INVITED", cursor: "page2" });
  expect(html).toMatch(/<h1[^>]*>Test applicant<\/h1>/);
  expect(html).toContain("Invited to orientation");
  expect(html).toContain("Next to act · Participant");
  expect(html).toContain("Complete the role orientation.");
  expect(html).not.toContain("Related pages");
  expect(html).toContain("Back to applications");
  expect(html).toContain("status=ORIENTATION_INVITED&amp;cursor=page2");
  expect(html).toContain("Decision history");
  expect(html).toContain("receipt");
  expect(html).toContain("Older history");
  expect(html).toContain("Saved response");
  expect(html).not.toContain("Evaluate eligibility");
});

it("shows the same offer owner on the admin list and detail, with the saved match requirements", async () => {
  data.navigation.mockResolvedValue({ manage: true, templates: true });
  data.options.mockResolvedValue({ company: { id: "company", name: "Test employer" }, divisions: [], versions: [] });
  const adminFacts = { offer: { status: "ISSUED", expiresAt: null }, match: { terms: "Graduate education", minimumCompletedLevels: 2 } };
  data.list.mockResolvedValue({ records: [{ ...row, status: "OFFER", applicationId: null, candidate: "Test applicant", adminFacts }], nextCursor: null });
  data.detail.mockResolvedValue({ ...record("OFFER", false), management: { version: 1, permissions: {}, history: [], adminFacts } });
  const browse = async (query: Record<string, string>) => renderToStaticMarkup(await ApplicationWorkspace({
    userId: "admin", realm: "jobs", base: "/admin", query: { view: "applications", control: "boss", ...query } }));
  const list = await browse({});
  const detail = await browse({ reference: "record" });
  for (const page of [list, detail]) {
    expect(page).toContain("Next to act · Participant");
    expect(page).toContain("Accept or decline the issued offer.");
  }
  expect(list).not.toContain("Draft application");
  expect(detail).toContain("Automatically matched");
  expect(detail).toContain("Graduate education");
  expect(detail).toContain("2 completed levels required");
});

it("keeps blocked drafts off the participant's to-do list in both admin views", async () => {
  data.navigation.mockResolvedValue({ manage: true, templates: true });
  data.options.mockResolvedValue({ company: { id: "company", name: "Test employer" }, divisions: [], versions: [] });
  data.list.mockResolvedValue({ records: [{ ...row, status: "DRAFT", candidate: "Test applicant", adminFacts: { submissionBlocked: true } }], nextCursor: null });
  data.detail.mockResolvedValue({ ...record("DRAFT", false), roleFull: true, management: { version: 1, permissions: {}, history: [] } });
  for (const query of [{}, { reference: "record" }]) {
    const html = renderToStaticMarkup(await ApplicationWorkspace({ userId: "admin", realm: "jobs", base: "/admin",
      query: { view: "applications", control: "boss", ...query } }));
    expect(html).toContain("This job is currently unavailable for submission.");
    expect(html).not.toContain("Complete and submit the application.");
  }
});
