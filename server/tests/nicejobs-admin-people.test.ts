import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { SupportRequests } from "@server/views/app/nicejobs/support-requests";
import { ParticipantManagementWorkspace } from "@server/views/app/nicejobs/participant-management-workspace";
import { EmployeeWorkspace } from "@server/views/app/nicejobs/employee-workspace";

const read = vi.hoisted(() => ({
  requests: vi.fn(), routing: vi.fn(), staff: vi.fn(), appointment: vi.fn(),
  navigation: vi.fn(), enrollments: vi.fn(),
}));
vi.mock("@server/services/nicejobs/participant-account", () => ({ participantAccount: { list: read.requests, routing: read.routing } }));
vi.mock("@server/services/nicejobs/participant-dashboard", () => ({ dashboardRead: async (load: () => unknown) => ({ status: "AVAILABLE", data: await load() }) }));
vi.mock("@server/services/nicejobs/participant-management", () => ({ participantManagement: { staff: read.staff } }));
vi.mock("@server/services/nicejobs/staff-role-management", () => ({ staffRoleManagement: { detail: read.appointment } }));
vi.mock("@server/services/nicejobs/onboarding", () => ({ onboardingService: { list: read.enrollments } }));
vi.mock("@server/views/app/nicejobs/goals-panel", () => ({ GoalsPanel: () => null }));
vi.mock("@server/views/app/nicejobs/learning-overview", () => ({ LearningOverview: () => null }));
vi.mock("@server/views/app/nicejobs/earnings-summary", () => ({ EarningsSummary: () => null }));
vi.mock("@server/services/nicejobs/employee", () => ({ employeeService: { navigation: read.navigation } }));
vi.mock("@server/view-actions/ssr-function", () => ({
  saveParticipantAccount: vi.fn(), updateStaffAccess: vi.fn(), niceJobsAction: vi.fn(), updateAccountLifecycle: vi.fn(),
}));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));
const props = { userId: "reviewer", base: "/sites/jobs/admin", realm: "jobs" };
const created = new Date("2026-12-15T13:45:00Z");

beforeEach(() => vi.clearAllMocks());

it("puts open support requests before routing and distinguishes reviewer ownership in the admin queue", async () => {
  read.requests.mockResolvedValue(["reviewer", null, "another"].map((assignedToUserId, i) => ({
    id: "case-" + i, subject: "Support issue " + i, message: "Please check this record.", status: "OPEN", assignedToUserId, createdAt: created, updatedAt: created,
  })));
  read.routing.mockResolvedValue("reviewer@example.test");
  const html = renderToStaticMarkup(await SupportRequests({ ...props, staff: true, caseStatus: "OPEN" }));
  expect(html.indexOf("Request queue")).toBeLessThan(html.indexOf("Route new requests"));
  for (const text of ["Assigned to you", "Shared queue", "Assigned to a reviewer", "Respond and resolve", "Reassign reviewer"]) expect(html).toContain(text);
  expect(html).toContain("caseStatus=OPEN&amp;caseId=case-1");
  const participant = renderToStaticMarkup(await SupportRequests({ ...props, staff: false }));
  expect(participant).toContain("My support requests");
  expect(participant).not.toMatch(/Request queue|Route new requests|Assigned to a reviewer|Shared queue/);
});

it("keeps the staff directory search and page on the path to an appointment and back", async () => {
  read.staff.mockResolvedValue({ records: [{
    id: "appointment", name: "Sam Reviewer", designation: "Reviewer", status: "ACTIVE", startDate: created,
    memberships: [], canManageAccess: true,
  }], next: null });
  const view = "staff-access", query = { companyId: "group", search: "Sam", cursor: "page-two" };
  const directory = renderToStaticMarkup(await ParticipantManagementWorkspace({ ...props, view, query }));
  expect(directory).toContain("appointmentId=appointment&amp;search=Sam&amp;cursor=page-two");
  read.appointment.mockResolvedValue({ displayName: "Sam Reviewer", status: "ACTIVE", expected: "1", assigned: [], choices: [],
    account: { status: "ARCHIVED", updatedAt: created }, history: { events: [], next: null }, sessions: [] });
  const appointment = renderToStaticMarkup(await ParticipantManagementWorkspace({ ...props, view, query: { ...query, appointmentId: "appointment" } }));
  expect(appointment).toContain("companyId=group&amp;search=Sam&amp;cursor=page-two");
  expect(appointment).toContain("No roles assigned.");
  expect(appointment).toContain("No active sessions.");
  expect(appointment).not.toContain("Suspend access");
});

it("links eligible candidates to their scoped activation record and provides a readable empty queue", async () => {
  read.navigation.mockResolvedValue({ activate: true });
  const options = { ...props, adminViews: ["activation"], query: { view: "activation", companyId: "group" } };
  read.enrollments.mockResolvedValue({ records: [{ candidate: "Test person", title: "Advisor", division: "Campus", reference: "candidate-a" }], nextCursor: null });
  const items = renderToStaticMarkup(await EmployeeWorkspace(options));
  expect(items).toContain('aria-label="Candidates ready for activation"');
  expect(items).toContain("companyId=group&amp;applicationReference=candidate-a");
  expect(items).toContain("Advisor · Campus");
  read.enrollments.mockResolvedValue({ records: [], nextCursor: null });
  expect(renderToStaticMarkup(await EmployeeWorkspace(options))).toContain("No readiness-backed candidates in this scope.");
});
