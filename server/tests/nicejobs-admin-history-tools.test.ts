import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { createAdminHistory } from "@server/services/nicejobs/admin-history";
import { createAdminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";

const { boundary, operationsList } = vi.hoisted(() => ({ boundary: vi.fn(), operationsList: vi.fn() }));
vi.mock("@server/services/nicejobs/employee", () => ({ createEmployeeService: () => ({ internal: { boundary } }) }));
vi.mock("@server/services/domain/operations-service", () => ({ createOperationsService: () => ({ list: operationsList }) }));

function fixture(permissions: Record<string, string[]>) {
  boundary.mockResolvedValue({ company: { id: "co" }, product: { id: "product" }, personId: "me", ctx: {
    nodes: ["east", "west"].map(id => ({ id, type: "DIVISION", parentId: "co" })),
    organizationIds: (key: string) => permissions[key] ?? [],
  } });
  const models = {
    organization: { findMany: vi.fn().mockResolvedValue([]) }, auditEvent: { findMany: vi.fn().mockResolvedValue([]) },
    niceJobsAdmission: { findMany: vi.fn().mockResolvedValue([]) }, niceJobsAssignment: { findMany: vi.fn().mockResolvedValue([]) },
    niceJobsLead: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const db = { ...models, $transaction: vi.fn(async fn => fn(models)) } as unknown as PrismaClient;
  return { ...models, history: createAdminHistory(db), tools: createAdminWorkspaceTools(db) };
}
it("intersects command and audit grants before filtering report rows", async () => {
  const split = fixture({ "audit.read": ["west"], "nicejobs.command.read": ["east"] });
  await expect(split.history.audit("viewer")).rejects.toThrow("unavailable");
  expect(split.auditEvent.findMany).not.toHaveBeenCalled();
  const f = fixture({ "audit.read": ["east", "west"], "nicejobs.command.read": ["east"] });
  await f.history.audit("viewer", { result: "DENIED", search: "event", limit: 10 });
  const query = f.auditEvent.findMany.mock.calls[0][0];
  expect(query.where).toMatchObject({ organizationId: { in: ["east"] }, action: { startsWith: "nicejobs." }, result: "DENIED" });
  expect(query.where.AND[1].OR).toContainEqual({ action: { contains: "event", mode: "insensitive" } });
  expect(query.take).toBe(11);
  for (const key of ["metadata", "ipAddress", "userAgent"]) expect(query.select).not.toHaveProperty(key);
});
it("restricts linked enquiry filters and hides enquiry identifiers without CRM access", async () => {
  const f = fixture({ "nicejobs.finance.reconcile": ["east"] });
  await expect(f.history.admissions("viewer", { enquiry: "LINKED" })).rejects.toThrow("unavailable");
  f.niceJobsAdmission.findMany.mockResolvedValue([{ id: "adm", status: "PENDING_VERIFICATION", enquiryId: "private-enquiry", recordedByUserId: "clerk",
    recordedBy: { personId: "me" }, referral: { assignment: { divisionId: "east", profile: { personId: "student" }, version: { title: "Role" } } }, sourceEvents: [] }]);
  const page = await f.history.admissions("viewer", { evidence: "VERIFIED" });
  expect(f.niceJobsAdmission.findMany.mock.calls[0][0].where.sourceEvents.some.status).toBe("VERIFIED");
  expect(page.records[0]).toMatchObject({ enquiryId: null, canVerify: false });
});
it("queries only search sources authorized in the selected division", async () => {
  const f = fixture({ "nicejobs.command.read": ["east", "west"], "nicejobs.finance.reconcile": ["east"],
    "person.read": ["west"], "nicejobs.workspace.read": ["west"] });
  await f.tools.search("viewer", { search: "Admissions", divisionId: "east" });
  expect(f.niceJobsAdmission.findMany).toHaveBeenCalledOnce();
  expect(f.niceJobsAssignment.findMany).not.toHaveBeenCalled();
  expect(f.niceJobsLead.findMany).not.toHaveBeenCalled();
  await expect(f.tools.search("viewer", { companyId: "other", search: "x" })).rejects.toThrow();
});
it("uses the dashboard permission intersection and both partner identities for the pending queue", async () => {
  const f = fixture({ "nicejobs.finance.reconcile": ["east", "west"], "nicejobs.command.read": ["east"] });
  await f.history.admissions("viewer", { admissionQueue: "pending", opportunity: "JOB-DCM" });
  const where = f.niceJobsAdmission.findMany.mock.calls[0][0].where;
  expect(where.status).toBe("PENDING_VERIFICATION");
  expect(where.referral.version.template.code).toBe("JOB-DCM");
  expect(where.referral.assignment.version.template.code).toBe("JOB-DCM");
  expect(where.referral.assignment.divisionId.in).toEqual(["east"]);
  await expect(f.history.admissions("viewer", { admissionQueue: "pending", status: "VERIFIED" })).rejects.toThrow();
});
it("intersects recipient-visible notification records with command scope", async () => {
  const f = fixture({ "nicejobs.command.read": ["east"], "notification.read": ["east", "west"] });
  operationsList.mockResolvedValue(["east", "west"].map(organizationId => ({ id: organizationId, organizationId, title: "Update", message: "Recorded",
    createdAt: new Date(), readAt: null })));
  const inbox = await f.tools.notifications("viewer", { read: "unread" });
  expect(operationsList).toHaveBeenCalledWith("viewer", "notifications", { organizationId: undefined, read: "unread" });
  expect(inbox.records.map(row => row.id)).toEqual(["east"]);
  await expect(f.tools.notifications("viewer", { divisionId: "west" })).rejects.toThrow();
});
