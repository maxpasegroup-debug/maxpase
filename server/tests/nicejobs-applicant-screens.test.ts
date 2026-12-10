import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationWorkspace } from "@server/views/app/nicejobs/application-workspace";
import { AccessError } from "@server/services/authorization/engine";

const data = vi.hoisted(() => ({
  navigation: vi.fn(), opportunities: vi.fn(), list: vi.fn(), detail: vi.fn(), options: vi.fn(),
}));
vi.mock("@server/services/nicejobs/applications", () => ({ applicationService: data }));
vi.mock("@server/services/nicejobs/onboarding", () => ({
  onboardingService: { navigation: async () => ({ own: false, reviews: false, manage: false }) },
}));
vi.mock("@server/services/nicejobs/pre-offer", () => ({ preOfferService: { detail: async () => null } }));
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
