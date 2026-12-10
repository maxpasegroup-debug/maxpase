import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Gateway from "@server/views/sites/[site]/gateway/page";
import { AccessError } from "@server/services/authorization/engine";
import { gatewayRecordLabels, gatewayRecordViews } from "@client/lib/gateway-records";
import GatewayError from "@client/app/sites/[site]/gateway/error";
import Loading from "@client/app/sites/[site]/gateway/loading";

const mocks = vi.hoisted(() => ({
  read: vi.fn(), identity: vi.fn(), training: vi.fn(), step: vi.fn(), search: vi.fn(), site: vi.fn(),
}));
vi.mock("@server/views/app/nicejobs/participant-dashboard", () => ({ ParticipantDashboard: vi.fn() }));
vi.mock("@server/services/portals/service", () => ({ portalService: { dashboard: mocks.read } }));
vi.mock("@server/services/portals/session", () => ({ getRegistrationIdentity: mocks.identity, getAuthorizedPortalSession: vi.fn(), getLegacyJobsAdmin: vi.fn() }));
vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths: {
  home: "/sites/jobs", login: "/sites/jobs/login", gateway: "/sites/jobs/gateway", signup: "/sites/jobs/signup",
} }) }));
vi.mock("@server/services/nicejobs/onboarding", async real => ({ ...await real<typeof import("@server/services/nicejobs/onboarding")>(), onboardingService: { navigation: mocks.training } }));
vi.mock("@server/services/nicejobs/registration-access", async real => ({ ...await real(), currentRegistrationStep: mocks.step }));
vi.mock("@server/services/security/rate-limit", async real => ({ ...await real(), consumeSecurityBudget: vi.fn() }));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real(), useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ site: mocks.site() }), useSearchParams: () => new URLSearchParams(mocks.search()) }));

const data = {
  programs: [{ id: "p1", name: "Foundation intake", status: "ACTIVE", kind: "COURSE" }],
  records: [
    { id: "t1", title: "Intake review", status: "IN_PROGRESS", dueAt: new Date("2020-01-02T00:00:00Z") },
    { id: "t2", title: "Outreach call", status: "COMPLETED", dueAt: new Date("2020-01-01T00:00:00Z") },
    { id: "t3", title: "Schedule interview", status: "TODO", dueAt: null },
  ], nextCursor: "next & more",
};
const visit = (view: string, query: Record<string,string|string[]> = {}) => Gateway({
  params: Promise.resolve({ site: "jobs" }), searchParams: Promise.resolve({ view, ...query }),
});
const html = async (view: string, query?: Record<string,string|string[]>) => renderToStaticMarkup(await visit(view, query));
function href(markup: string, name: string) {
  for (const match of markup.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (match[2].replace(/<[^>]+>/g,"").trim() === name) return new URL(match[1].replaceAll("&amp;", "&"), "http://localhost");
  }
  throw Error("Missing link " + name);
}

describe("participant gateway record lists", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.identity.mockResolvedValue({ session: { userId: "participant", email: "participant@example.invalid" }, access: {} });
    mocks.step.mockResolvedValue(7); mocks.training.mockResolvedValue({ own: true }); mocks.read.mockResolvedValue(data);
    mocks.site.mockReturnValue("jobs");
  });
  it.each(gatewayRecordViews)("renders %s through the signed-in route and preserves the original navigation", async view => {
    const page = await html(view, { cursor: "p2" });
    expect(page).toContain(">" + gatewayRecordLabels[view] + "</h1>");
    expect(mocks.read).toHaveBeenCalledWith("participant", "jobs", view, "p2");
    expect(page).toContain("participant@example.invalid"); expect(page).toContain("Sign out");
    for (const target of gatewayRecordViews) expect(href(page,gatewayRecordLabels[target]).searchParams.get("view")).toBe(target);
    for (const [name, target] of [["My workspace","overview"],["Opportunities","opportunities"],["My applications","my-applications"],["My onboarding","my-onboarding"]]) {
      expect(href(page,name).searchParams.get("view")).toBe(target);
    }
    if (view === "programs") { expect(page).toContain("Foundation intake"); expect(page).toContain("Course"); expect(page).not.toContain("Intake review"); }
    else { expect(page).toContain("Intake review"); expect(page).not.toContain("Foundation intake"); }
  });
  it("preserves page and filter values independently and resets scope when switching lists", async () => {
    const params = { search: " IntAKe ", status: "IN_PROGRESS", cursor: "previous/page" };
    const page = await html("tasks", params);
    expect(page).toContain("Intake review"); expect(page).not.toContain("Outreach call"); expect(page).toContain("1 of 3 tasks on this page");
    expect(Object.fromEntries(href(page,"Next page").searchParams)).toEqual({ view: "tasks", search: "IntAKe", status: "IN_PROGRESS", cursor: "next & more" });
    expect(Object.fromEntries(href(page,"First page").searchParams)).toEqual({ view: "tasks", search: "IntAKe", status: "IN_PROGRESS" });
    expect(Object.fromEntries(href(page,"Clear filters").searchParams)).toEqual({ view: "tasks", cursor: "previous/page" });
    expect(Object.fromEntries(href(page,"Goals").searchParams)).toEqual({ view: "goals" });
  });
  it("keeps unavailable status selections and allows paging beyond a page with zero matches", async () => {
    const page = await html("tasks", { status: "BLOCKED" });
    expect(page).toContain("Blocked"); expect(page).toContain("No matching tasks on this page");
    expect(href(page,"Next page").searchParams.get("status")).toBe("BLOCKED");
  });
  it.each(gatewayRecordViews)("uses scope-safe empty and end-of-list messages for %s", async view => {
    mocks.read.mockResolvedValue({ programs: [], records: [], nextCursor: null });
    mocks.training.mockResolvedValue({ own: false });
    const empty = await html(view); expect(empty).toContain("No " + view + " available"); expect(empty).not.toContain("My onboarding");
    expect(empty).not.toContain("Next page"); expect(empty).not.toContain("Search this page");
    const last = await html(view, { cursor: "p3" }); expect(last).toContain("End of the " + view + " list");
    expect(href(last,"First page").searchParams.has("cursor")).toBe(false);
  });
  it("distinguishes deadlines from target dates and limits overdue to open tasks with a past deadline", async () => {
    mocks.read.mockResolvedValue({ ...data, records: [...data.records,
      { ...data.records[0], id: "t4", status: "CANCELLED" }, { ...data.records[0], id: "t5", status: "IMPORTED" },
      { ...data.records[0], id: "t6", dueAt: new Date("2099-02-01") }] });
    const tasks = await html("tasks");
    expect(tasks.match(/>Overdue</g)).toHaveLength(1);
    expect(tasks).toContain("2 Jan 2020"); expect(tasks).toContain("00:00"); expect(tasks).toContain(" UTC"); expect(tasks).toContain("No due date set");
    for (const view of ["projects","goals"]) {
      const page = await html(view); expect(page).toContain("Target date"); expect(page).toContain("No target date set"); expect(page).not.toContain("Overdue");
    }
  });
  it("preserves registration, cursor validation and portal access redirects", async () => {
    mocks.step.mockResolvedValueOnce(2);
    await expect(visit("programs")).rejects.toMatchObject({ digest: expect.stringContaining("/signup/about-you") }); expect(mocks.read).not.toHaveBeenCalled();
    await expect(visit("projects",{cursor:"x".repeat(201)})).rejects.toMatchObject({ digest: expect.stringContaining("404") }); expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockRejectedValueOnce(new AccessError("denied"));
    await expect(visit("tasks")).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/login") });
    mocks.read.mockRejectedValueOnce(new Error("temporary outage"));
    await expect(visit("goals")).rejects.toThrow("temporary outage");
  });
  it.each(gatewayRecordViews)("names %s in the loading and retry states", view => {
    mocks.search.mockReturnValue("view=" + view);
    expect(renderToStaticMarkup(Loading())).toContain("Loading " + view);
    const error = renderToStaticMarkup(GatewayError({ retry: vi.fn() }));
    expect(error).toContain(gatewayRecordLabels[view] + " couldn’t load"); expect(error).toContain("Try again");
  });
});
