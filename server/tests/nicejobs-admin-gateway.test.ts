import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import Gateway from "@server/views/sites/[site]/gateway/page";

const { authority, session } = vi.hoisted(() => ({
  authority: vi.fn(),
  session: vi.fn(async () => ({
    access: { directorAppointment: false },
    session: { userId: "participant", email: "participant@example.invalid" },
  }) as { access: { directorAppointment: boolean }; session: { userId: string; email: string } } | null),
}));
vi.mock("@server/views/app/nicejobs/participant-dashboard", () => ({ ParticipantDashboard: vi.fn() }));
vi.mock("@server/views/app/nicejobs/boss-workspace", () => ({ BossWorkspace: () => "Director workspace" }));
vi.mock("@server/services/group/boss-service", () => ({ bossService: { authority } }));
vi.mock("@server/services/portals/request", () => ({
  requestPortal: async () => ({ site: { id: "jobs" }, paths: { gateway: "/sites/jobs/gateway", login: "/sites/jobs/login" } }),
}));
vi.mock("@server/services/portals/session", () => ({
  getAuthorizedPortalSession: session,
}));
vi.mock(import("@server/services/security/rate-limit"), async importOriginal => ({
  ...await importOriginal(), consumeSecurityBudget: vi.fn(),
}));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

function openAdmin() {
  return Gateway({ params: Promise.resolve({ site: "jobs" }), searchParams: Promise.resolve({ control: "boss" }) });
}

it("gives a signed-in participant a path back to their workspace and an account switch", async () => {
  authority.mockRejectedValueOnce(new AccessError("Access denied"));
  const html = renderToStaticMarkup(await openAdmin());
  expect(html).toContain("Admin access required");
  expect(html).toContain("participant@example.invalid");
  expect(html).toContain('href="/sites/jobs/gateway?view=home"');
  expect(html).toContain("Switch account");
  expect(html).not.toContain("Executive dashboard");
});

it("propagates an unexpected authority failure", async () => {
  const failure = new Error("Database unavailable");
  authority.mockRejectedValueOnce(failure);
  await expect(openAdmin()).rejects.toBe(failure);
});

it("sends a signed-out visitor to the Jobs login", async () => {
  session.mockResolvedValueOnce(null);
  await expect(openAdmin()).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/login") });
});

it("opens the admin workspace for an appointed Director", async () => {
  session.mockResolvedValueOnce({ access: { directorAppointment: true }, session: { userId: "director", email: "director@example.invalid" } });
  expect(renderToStaticMarkup(await openAdmin())).toContain("Director workspace");
});
