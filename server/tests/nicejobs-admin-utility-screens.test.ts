import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { IntroVideoSettings } from "@client/app/app/nicejobs/intro-video-settings";
import { AdminAuditHistory } from "@server/views/app/nicejobs/admin-audit-history";
import { AdminRecordSearch } from "@server/views/app/nicejobs/admin-record-search";
import { AdminPermissions } from "@server/views/app/nicejobs/admin-permissions";
import { niceJobsPlatformPermissions } from "@server/services/authorization/registry";

const reads = vi.hoisted(() => ({ audit: vi.fn(), search: vi.fn(), permissions: vi.fn() }));
vi.mock("@server/services/nicejobs/admin-permissions", () => ({ adminPermissions: { read: reads.permissions } }));
vi.mock("@server/services/nicejobs/admin-history", () => ({ adminHistory: { audit: reads.audit } }));
vi.mock("@server/services/nicejobs/admin-workspace-tools", () => ({ adminWorkspaceTools: { search: reads.search } }));
vi.mock("@server/view-actions/ssr-function", () => ({ manageNiceJobsIntroMedia: vi.fn(), updateStaffAccess: vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));
const base = "/sites/jobs/admin";
const props = { base, realm: "jobs", userId: "staff" };

it("shows the platform owner and effective Finance access", async () => {
  reads.permissions.mockResolvedValue({ name: "Admin", email: "owner@example.invalid", active: true, keys: niceJobsPlatformPermissions.map(p => p.key) });
  const html = renderToStaticMarkup(await AdminPermissions(props));
  expect(html).toContain("NICEJOBS Owner");
  expect(html).toContain("Finance");
  expect(html).toContain("Granted");
  expect(html).not.toContain("Verify with Railway");
  reads.permissions.mockResolvedValue({ name: "Admin", active: false, keys: [] });
  expect(renderToStaticMarkup(await AdminPermissions(props))).not.toContain("Granted");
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
