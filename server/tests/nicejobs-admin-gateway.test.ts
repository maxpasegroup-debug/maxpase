import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import Gateway from "@server/views/sites/[site]/gateway/page";
import PortalLogin from "@server/views/sites/[site]/login/page";
import AdminWorkspacePage from "@client/app/sites/[site]/admin/workspaces/[workspace]/page";
import AdminEntry from "@client/app/sites/[site]/admin/page";
import { niceJobsControlGroup } from "@client/lib/nicejobs-control-navigation";

const { session, legacy, registration } = vi.hoisted(() => ({ session: vi.fn(), legacy: vi.fn(), registration: vi.fn() }));
vi.mock("@server/services/portals/session", () => ({ getRegistrationIdentity: session, getAuthorizedPortalSession: session, getLegacyJobsAdmin: legacy }));
vi.mock("@server/models/db", () => ({ prisma: { niceJobsRegistration: { findUnique: registration } } }));
vi.mock("@server/views/app/nicejobs/participant-dashboard", () => ({ ParticipantDashboard: ({userId}: {userId: string}) => "Participant " + userId }));
vi.mock("@server/views/app/nicejobs/boss-workspace", () => ({ BossWorkspace: ({userId, base, query}: {userId: string; base: string; query: Record<string, string>}) => ["Admin", userId, base, query.view, query.companyId, query.reference].filter(Boolean).join(" ") }));
vi.mock("@client/app/sites/[site]/phone-auth-form", () => ({ JobsPhoneAuthForm: ({ admin }: {admin: boolean}) => admin ? "Admin sign in" : "Participant sign in" }));
vi.mock("@server/services/portals/request", () => ({
  requestPortal: async () => ({ site: { id: "jobs" }, paths: { signup: "/sites/jobs/signup", admin: "/sites/jobs/admin", gateway: "/sites/jobs/gateway", login: "/sites/jobs/login" } }),
}));
vi.mock(import("@server/services/security/rate-limit"), async importOriginal => ({ ...await importOriginal(), consumeSecurityBudget: vi.fn() }));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

const props = (query: Record<string, string> = {}) => ({ params: Promise.resolve({ site: "jobs" }), searchParams: Promise.resolve(query) });
const admin = { access: { directorAppointment: true }, session: { userId: "director" } };
const participant = { access: { directorAppointment: false }, session: { userId: "advisor" } };
beforeEach(() => { session.mockReset(); legacy.mockReset(); registration.mockResolvedValue({ status: "APPROVED", emailProviderId: "sent" }); });

it("opens bookmarked published jobs at their own URL and uses the path to choose the page", async () => {
  session.mockResolvedValue(admin);
  await expect(AdminEntry(props({view:"published", companyId:"company", versionId:"job-1"}))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin/workspaces/published?companyId=company&versionId=job-1;"),
  });
  const render = async (workspace: string, query: Record<string, string>) => renderToStaticMarkup(await AdminWorkspacePage({
    params: Promise.resolve({ site:"jobs", workspace }), searchParams: Promise.resolve(query),
  }));
  expect(await render("published", {view:"applications", companyId:"company"})).toContain("Admin director /sites/jobs/admin published company");
  await expect(render("applications", {companyId:"company", reference:"candidate-1"})).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=company;"),
  });
  await expect(AdminEntry(props({ view:"applications", divisionId:"east", reference:"candidate-1", status:"OFFER" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=templates&divisionId=east;"),
  });
  await expect(render("not-a-workspace", {})).rejects.toThrow("404");
});

it.each(["training-management", "onboarding", "my-reviews", "content-management", "knowledge-detail"])(
  "sends old %s bookmarks to Job postings with just the business scope", async view => {
    session.mockResolvedValue(admin);
    const query = { companyId: "co", divisionId: "area", reference: "enrollment", versionId: "content", trainingTab: "content", editLesson: "lesson" };
    const redirect = { digest: expect.stringContaining("/sites/jobs/admin/workspaces/templates?companyId=co&divisionId=area;") };
    await expect(AdminEntry(props({ view, ...query }))).rejects.toMatchObject(redirect);
    await expect(AdminWorkspacePage({ params: Promise.resolve({site:"jobs", workspace:view}), searchParams: Promise.resolve(query) }))
      .rejects.toMatchObject(redirect);
  },
);

it("redirects old setup and journey bookmarks to Job postings", async () => {
  session.mockResolvedValue(admin);
  const query = { view: "job-setup", companyId: "co", divisionId: "area" };
  await expect(Gateway(props(query))).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/admin?view=job-setup&companyId=co&divisionId=area;") });
  await expect(AdminEntry(props(query))).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=co&divisionId=area;") });
  await expect(AdminEntry(props({ ...query, arrange: "1" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=co&divisionId=area&section=levels;"),
  });
  await expect(AdminEntry(props({ ...query, view: "programme-management" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=co&divisionId=area&section=levels;"),
  });
  await expect(AdminEntry(props({ ...query, view: "programme-management", section: "versions", after: "v1" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=co&divisionId=area&section=versions&after=v1;"),
  });
});

it("retires the admin Mentor workspace and sends retired participant links home", async () => {
  session.mockImplementation((_site, _allow, workspace) => workspace === "admin" ? admin : participant);
  expect(niceJobsControlGroup("mentor-control")).toBeNull();
  expect(niceJobsControlGroup("admin-communications")).toBeTruthy();
  await expect(Gateway(props({ view: "mentor-control" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=mentor-control;"),
  });
  await expect(AdminEntry(props({ view: "mentor-control" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin;"),
  });
  for (const view of ["mentor", "worker-sia"]) {
    await expect(Gateway(props({ view }))).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/gateway?view=home;") });
  }
});

it("returns old admission bookmarks to Job postings without bringing programme or learner filters along", async () => {
  session.mockResolvedValue(admin);
  expect(niceJobsControlGroup("admissions")).toBeNull();
  for (const view of ["applications", "finance-exceptions"]) {
    expect(niceJobsControlGroup(view)).toBe("admissions");
  }
  await expect(Gateway(props({ view: "admissions" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=admissions;"),
  });
  const oldFilters = { companyId: "company", divisionId: "north", programmeId: "programme", editParticipant: "learner", section: "intake" };
  const redirect = { digest: expect.stringContaining("/sites/jobs/admin?view=templates&companyId=company&divisionId=north;") };
  for (const view of ["admissions", "programme-admissions"]) {
    await expect(AdminEntry(props({ view, ...oldFilters }))).rejects.toMatchObject(redirect);
  }
  await expect(AdminWorkspacePage({
    params: Promise.resolve({ site: "jobs", workspace: "programme-admissions" }),
    searchParams: Promise.resolve({ ...oldFilters, view: "templates" }),
  })).rejects.toMatchObject(redirect);
});

it("keeps legacy admin links and their filters in one console", async () => {
  await expect(Gateway(props({ view: "drafts", companyId: "company", compose: "new" }))).rejects.toMatchObject({
    digest: expect.stringContaining("/sites/jobs/admin?view=drafts&companyId=company&compose=new")
  });
  expect(session).not.toHaveBeenCalled();
});

it("shows the admin sign-in screen to a visitor with only a participant session", async () => {
  session.mockImplementation((_site, _allow, workspace) => workspace === "admin" ? null : participant);
  expect(renderToStaticMarkup(await AdminEntry(props()))).toContain("Admin sign in");
  expect(session).toHaveBeenCalledWith({ id: "jobs" }, false, "admin");
});

it("opens the matching activation flow from an invitation and keeps plain login available", async () => {
  const invite = "686da474-5781-4ec3-a123-c3cfb3d45258";
  for (const query of [{ invite }, { invite, method: "email" }]) {
    await expect(PortalLogin({ params: props().params, searchParams: Promise.resolve(query) })).rejects.toMatchObject({
      digest: expect.stringContaining(`/sites/jobs/activate?challenge=${invite}${query.method ? "&method=email" : ""};`)
    });
  }
  expect(renderToStaticMarkup(await PortalLogin(props()))).toContain("Participant sign in");
});

it("renders the identity belonging to each dashboard with both sessions present", async () => {
  session.mockImplementation((_site, _allow, workspace) => workspace === "admin" ? admin : participant);
  expect(renderToStaticMarkup(await AdminEntry(props()))).toContain("Admin director /sites/jobs/admin");
  expect(renderToStaticMarkup(await Gateway(props({ view: "home" })))).toContain("Participant advisor");
});

it("opens Job postings for an admin following the old personal onboarding link", async () => {
  session.mockImplementation((_site, _allow, workspace) => workspace === "admin" ? admin : null);
  for (const page of [Gateway, AdminEntry]) {
    await expect(page(props({ view: "my-onboarding" }))).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/admin/workspaces/templates") });
  }
});

it("sends a signed-out participant to participant login and migrates a verified legacy admin", async () => {
  await expect(Gateway(props())).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/login") });
  legacy.mockResolvedValue({ token: "legacy" });
  await expect(AdminEntry(props({ view: "drafts" }))).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/admin/session?view=drafts") });
});

it.each(["PENDING", "AWAITING_AUTOMATIC_APPROVAL", "UNDER_REVIEW", "REJECTED", "DOCUMENT_ACCEPTANCE"])("routes a %s participant away from restricted dashboard views", async status => {
  session.mockResolvedValue(participant);
  registration.mockResolvedValue({ status, updatedAt: new Date(), emailProviderId: null });
  await expect(Gateway(props({ view: "worker-wallet" }))).rejects.toMatchObject({ digest: expect.stringContaining("/signup/complete") });
});

it("opens the dashboard while an approved participant's confirmation is queued", async () => {
  session.mockResolvedValue(participant);
  registration.mockResolvedValue({ status: "APPROVED", emailSentAt: null, emailProviderId: null });
  expect(renderToStaticMarkup(await Gateway(props({ view: "home" })))).toContain("Participant advisor");
});
