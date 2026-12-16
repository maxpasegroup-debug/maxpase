import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { IntroVideoSettings } from "@client/app/app/nicejobs/intro-video-settings";
import { AdminAuditHistory } from "@server/views/app/nicejobs/admin-audit-history";
import { AdminRecordSearch } from "@server/views/app/nicejobs/admin-record-search";
import { AdminPermissions } from "@server/views/app/nicejobs/admin-permissions";
import { niceJobsCompanyPermissions } from "@server/services/authorization/registry";

const reads = vi.hoisted(() => ({ audit: vi.fn(), search: vi.fn(), permissions: vi.fn() }));
vi.mock("@server/services/nicejobs/admin-permissions", () => ({ adminPermissions: { read: reads.permissions } }));
vi.mock("@server/services/nicejobs/admin-history", () => ({ adminHistory: { audit: reads.audit } }));
vi.mock("@server/services/nicejobs/admin-workspace-tools", () => ({ adminWorkspaceTools: { search: reads.search } }));
vi.mock("@server/view-actions/ssr-function", () => ({ manageNiceJobsIntroMedia: vi.fn(), updateStaffAccess: vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));
const base = "/sites/jobs/admin";
const props = { base, realm: "jobs", userId: "staff" };

it("shows the administrator's two permission scopes and only offers authorized changes", async () => {
  const account = { id: "membership", name: "Admin", active: true, hasGrant: false, expected: new Date(0).toISOString(), careerKeys: ["nicejobs.job.archive"], approved: [] };
  const render = async (changes: Record<string, unknown>) => {
    reads.permissions.mockResolvedValue({ company: "AIRA Skill City", accounts: [{ ...account, ...changes }] });
    return renderToStaticMarkup(await AdminPermissions(props));
  };
  const own = await render({ canChange: false });
  expect(own).toContain("Job postings");
  expect(own).toContain("Career Hub role");
  expect(own).not.toContain("GRANT_COMPANY");
  const editable = await render({ canChange: true });
  expect(editable).toContain('value="GRANT_COMPANY"');
  expect(editable).toContain('name="membershipId"');
  const granted = await render({ canChange: true, hasGrant: true, approved: niceJobsCompanyPermissions.map(p => p.key) });
  expect(granted).toContain('value="REVOKE_COMPANY"');
  expect(granted).not.toContain('value="GRANT_COMPANY"');
});

it("offers Railway verification only for the pinned account and shows the Finance confirmation after verification", async () => {
  const accounts = [{ id: "existing", name: "Admin", active: true, expected: new Date(0).toISOString(), careerKeys: [], approved: [] }];
  async function render(membershipId: string, verified: boolean) {
    reads.permissions.mockResolvedValue({ company: "AIRA Skill City", accounts, railway: { membershipId, configured: true, verified } });
    return renderToStaticMarkup(await AdminPermissions(props));
  }
  expect(await render("another", false)).not.toContain("Verify with Railway");
  const initial = await render("existing", false);
  expect(initial).toContain("Verify with Railway");
  expect(initial).not.toContain("Grant all permissions, including Finance");
  const review = await render("existing", true);
  expect(review).toContain("Railway administrator verified");
  expect(review).toContain("Grant all permissions, including Finance");
});

it("preserves the search scope when opening or clearing an admin result", async () => {
  reads.search.mockResolvedValue([{ kind: "Enquiry", id: "record", title: "Sample referral", description: "Pending", link: { view: "lead-detail", reference: "record" } }]);
  const html = renderToStaticMarkup(await AdminRecordSearch({ ...props, query: { companyId: "c", divisionId: "d", search: "Sample" } }));
  expect(html).toContain('role="search"');
  expect(html).toContain("view=lead-detail&amp;companyId=c&amp;divisionId=d&amp;reference=record");
  expect(html).toContain("view=admin-search&amp;companyId=c&amp;divisionId=d");
});

it("offers a scoped return from an empty older audit page", async () => {
  reads.audit.mockResolvedValue({ records: [], nextCursor: null, companyId: "c", divisions: [] });
  const html = renderToStaticMarkup(await AdminAuditHistory({ ...props, query: { companyId: "c", result: "DENIED", cursor: "last" } }));
  expect(html).toContain("No older events on this page");
  expect(html).toContain('href="/sites/jobs/admin?view=admin-audit&amp;companyId=c&amp;result=DENIED">Latest events');
  expect(html).not.toContain("Export this page");
});

it("identifies language drafts and keeps previews and publication actions separate", () => {
  const item = {
    id: "language", languageCode: "en", languageName: "English", title: "Welcome",
    draftAudioFileId: "private-audio", draftAudioThumbnailFileId: null, draftAudioDurationSeconds: 30,
    draftVideoFileId: null, draftVideoThumbnailFileId: null, draftVideoDurationSeconds: null,
    publishedMediaType: null, publishedMediaFileId: null, publishedThumbnailFileId: null, publishedDurationSeconds: null, publishedAt: null,
  };
  const html = renderToStaticMarkup(createElement(IntroVideoSettings, { base, realm: "jobs", organizationId: "c", items: [item] }));
  expect(html).toContain("Drafts: audio");
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('/sites/jobs/admin/intro-media-draft/en/audio');
  expect(html).toContain('name="operation" value="publish"');
  expect(html).not.toContain('name="operation" value="unpublish"');
  const empty = renderToStaticMarkup(createElement(IntroVideoSettings, { base, realm: "jobs", organizationId: "c", items: [] }));
  expect(empty).toContain("Add a language");
  expect(empty).toContain('name="languageCode"');
  expect(empty).not.toContain("Prepare English introduction");
});
