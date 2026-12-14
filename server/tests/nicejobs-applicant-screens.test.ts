import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationWorkspace } from "@server/views/app/nicejobs/application-workspace";
import { AccessError } from "@server/services/authorization/engine";

const data = vi.hoisted(() => ({
  navigation: vi.fn(), opportunities: vi.fn(), list: vi.fn(), detail: vi.fn(), options: vi.fn(), preOffer: vi.fn(),
}));
vi.mock("@server/services/nicejobs/applications", () => ({ applicationService: data }));
vi.mock("@server/services/nicejobs/onboarding", () => ({
  onboardingService: { navigation: async () => ({ own: false, reviews: false, manage: false }) },
}));
vi.mock("@server/services/nicejobs/pre-offer", () => ({ preOfferService: { detail: data.preOffer } }));
vi.mock("@server/services/nicejobs/recruitment", () => ({ recruitmentService: { detail: async () => ({ interviewRequired: false }) } }));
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
  it("keeps the selected job version and search on the start-application route", async () => {
    data.opportunities.mockResolvedValue({ records: [{ id: "job", title: row.title, company: row.company,
      engagement: "EMPLOYEE", areas: [{ divisionId: "area", division: { name: row.division } }] }], nextCursor: "more" });
    const html = await render({ view: "apply", versionId: "job", search: "coordinator" });
    expect(data.opportunities).toHaveBeenCalledWith("applicant", expect.objectContaining({ versionId: "job", search: "coordinator" }));
    expect(html).toContain('name="view" value="apply"');
    expect(html).toContain('name="versionId" value="job"');
    expect(html).toContain("Start application");
    expect(html).toContain("Next page");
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
    expect(html.indexOf("Application under review")).toBeLessThan(html.indexOf("Your application journey"));
    expect(html.indexOf("Your application journey")).toBeLessThan(html.indexOf("Withdraw application"));
    expect(html).toContain("status=SUBMITTED&amp;cursor=page2");
    expect(html).not.toContain("Save draft");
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
