import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KnowledgeWorkspace } from "@server/views/app/nicejobs/knowledge-workspace";
import { knowledgeDetailHref } from "@server/views/app/nicejobs/participant-knowledge";
import { AdminNotifications } from "@server/views/app/nicejobs/admin-notifications";
import { AccessError } from "@server/services/authorization/engine";

const service = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), options: vi.fn(), notifications: vi.fn() }));
vi.mock("@server/services/nicejobs/knowledge", () => ({ knowledgeService: service }));
vi.mock("@server/services/nicejobs/admin-workspace-tools", () => ({ adminWorkspaceTools: service }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn(), dashboardNotificationAction: vi.fn() }));
vi.mock("next/navigation", async original => ({ ...await original<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));

const stamp = new Date("2026-12-01T05:30:00Z");
const record = { id: "r1", content: { kind: "RESOURCE" }, number: 2, title: "Intake instructions", summary: "Before your first call.",
  purpose: "Prepare for intake", body: "Check the approved questions.", status: "PUBLISHED", priority: "HIGH", requiredAck: true,
  audience: "DIVISION", updatedAt: stamp, effectiveAt: stamp, resourceType: "PDF", steps: [], receipts: [] };
const list = { records: [record], timezone: "Asia/Kolkata", nextCursor: "next" };
const detail = { version: record, receipts: [], relatedSops: [], relatedJob: { code: "INTAKE" }, relatedJobVersion: { title: "Advisor", number: 2 }, timezone: list.timezone, canAck: true };
const message = { ...record, content: { kind: "COMMUNICATION" }, resourceType: null, title: "Intake update" };
const notification = { id: "notice", title: "Review requested", message: "Check the updated intake schedule.", createdAt: stamp, readAt: null };
async function render(view: string, fields: Record<string,string> = {}) {
  const props = { realm: "jobs", base: "/gateway", userId: "viewer", query: { view, ...fields } };
  return renderToStaticMarkup(view === "admin-notifications" ? await AdminNotifications({ ...props, base: "/admin" }) : await KnowledgeWorkspace(props));
}
const links = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([,href,body]) => ({
  url: new URL(href.replaceAll("&amp;","&"),"http://localhost"), text: body.replace(/<[^>]+>/g,"").trim(),
}));
function destination(html: string, name: string) {
  const link = links(html).find(link => link.text === name);
  expect(link, name).toBeDefined();
  return Object.fromEntries(link!.url.searchParams);
}
describe("participant knowledge and staff inbox screens", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    service.list.mockResolvedValue(list);
    service.detail.mockResolvedValue(detail);
    service.notifications.mockResolvedValue({ records: [notification], nextCursor: "older" });
  });
  it("retains filters and the cursor through the resource detail and return trip", async () => {
    const fields = { assignmentId: "work", priority: "HIGH", search: "Intake", required: "true", resourceType: "PDF", cursor: "page2" };
    const page = await render("worker-resources", fields);
    expect(service.list).toHaveBeenCalledWith("viewer", expect.objectContaining({ management: false, assignmentId: "work", after: "page2", required: true, resourceType: "PDF" }));
    const item = destination(page, record.title);
    expect(item).toMatchObject({ ...fields, view: "knowledge-detail", versionId: "r1" });
    expect(destination(await render("knowledge-detail", item), "Back to resources")).toEqual({ view: "worker-resources", ...fields });
    expect(destination(page, "Clear filters")).toEqual({ view: "worker-resources", assignmentId: "work" });
    expect(destination(page, "Next page").cursor).toBe("next");
    expect(destination(page, "First page").cursor).toBeUndefined();
  });
  it.each(["job-space", "share-resources", "search"] as const)("returns to the originating %s screen", async origin => {
    const fields = { from: origin, view: "worker-resources", reference: "application", assignmentId: "work", search: "Intake", cursor: "p2", category: "PDF" };
    const dest = new URL(knowledgeDetailHref("/gateway", fields, "r1", "RESOURCE"), "http://localhost");
    const html = await render("knowledge-detail", Object.fromEntries(dest.searchParams));
    const back = links(html).find(link => link.text.startsWith("Back to"))!.url.searchParams;
    expect(back.get("view")).toBe(origin); expect(back.get("cursor")).toBe("p2"); expect(back.get("search")).toBe("Intake");
    if (origin === "job-space") { expect(back.get("reference")).toBe("application"); expect(back.get("tab")).toBe("resources"); }
    expect(service.detail).toHaveBeenCalledWith("viewer", "r1", false, undefined, undefined, "work");
  });
  it("keeps filters and pagination inside the job resources tab", async () => {
    const page = await render("worker-resources", { from: "job-space", assignmentId: "work", reference: "application", search: "Intake" });
    expect(page).toMatch(/name="view" value="job-space"/);
    expect(page).toMatch(/name="reference" value="application"/);
    expect(page).not.toContain("<h1");
    expect(destination(page, "Next page")).toMatchObject({ view: "job-space", tab: "resources", assignmentId: "work", reference: "application" });
  });
  it("keeps the inbox origin when following a related procedure", async () => {
    service.detail.mockResolvedValue({ ...detail, version: { ...message, related: { id: "sop", number: 3, title: "Procedure" } } });
    const page = await render("knowledge-detail", { versionId: "r1", from: "worker-messages", unread: "true", cursor: "p2" });
    expect(destination(page, "Procedure · v3")).toMatchObject({ from: "worker-messages", versionId: "sop", kind: "SOP", unread: "true", cursor: "p2" });
  });
  it("shows read and acknowledgement independently and limits archive to eligible messages", async () => {
    service.list.mockResolvedValue({ ...list, records: [{ ...message, receipts: [{ readAt: stamp, acknowledgedAt: null }] }] });
    const inbox = await render("worker-messages", { unread: "true" });
    expect(service.list).toHaveBeenCalledWith("viewer", expect.objectContaining({ kind: "COMMUNICATION", unread: true }));
    expect(inbox).toContain(">Read<"); expect(inbox).toContain(">Acknowledgement required<");
    service.detail.mockResolvedValue({ ...detail, version: message, receipts: [{ readAt: stamp, acknowledgedAt: null }] });
    const pending = await render("knowledge-detail", { versionId: "r1" });
    expect(pending).toContain("Acknowledge this version"); expect(pending).not.toContain("Archive from my inbox"); expect(pending).not.toContain("Mark read");
    service.detail.mockResolvedValue({ ...detail, version: message, receipts: [{ readAt: stamp, acknowledgedAt: stamp }] });
    const acknowledged = await render("knowledge-detail", { versionId: "r1" });
    expect(acknowledged).toContain("Archive from my inbox"); expect(acknowledged).not.toContain("Acknowledge this version");
  });
  it("restores the content kind for a bookmarked list with a nondefault filter", async () => {
    service.list.mockResolvedValue({ ...list, records: [message] });
    service.detail.mockResolvedValue({ ...detail, version: message });
    const inbox = await render("worker-resources", { kind: "COMMUNICATION", priority: "HIGH" });
    const link = destination(inbox, message.title);
    expect(destination(await render("knowledge-detail", link), "Back to resources")).toMatchObject({
      view: "worker-resources", kind: "COMMUNICATION", priority: "HIGH",
    });
  });
  it("offers downloads and sharing only when supplied by the detail service", async () => {
    const file = { filename: "guide.pdf", mime: "application/pdf" };
    service.detail.mockResolvedValue({ ...detail, file, privateStorage: "CONFIGURED" });
    const html = await render("knowledge-detail", { versionId: "r1" });
    expect(links(html).find(link => link.text === "Download guide.pdf")?.url.pathname).toBe("/content/r1");
    expect(html).not.toContain("Copy message");
    service.detail.mockResolvedValue({ ...detail, customerMaterial: { title: "Intake", text: "Approved message", url: null } });
    expect(await render("knowledge-detail", { versionId: "r1" })).toContain("Copy message");
  });
  it("keeps read available when the viewer has no acknowledgement grant", async () => {
    service.detail.mockResolvedValue({ ...detail, version: message, canAck: false });
    const page = await render("knowledge-detail", { versionId: "r1" });
    expect(page).toContain("Mark read"); expect(page).not.toContain("Acknowledge this version"); expect(page).not.toContain("Archive from my inbox");
  });
  it("renders ordered instructions, warnings, task references and authorized attachments", async () => {
    service.detail.mockResolvedValue({ ...detail, version: { ...record, content: { kind: "SOP" }, steps: [{ id: "1", title: "Check identity",
      instruction: "Use the approved form.", checklist: "Record the date.", warning: "Keep records private.", escalation: "Contact your manager.", task: { title: "Intake" }, resource: { id: "r2", title: "Intake form" } }] } });
    const page = await render("knowledge-detail", { versionId: "r1", from: "worker-sops" });
    for (const text of ["Procedure steps", "Check identity", "Record the date.", "Keep records private.", "Contact your manager.", "Related task", "Job code", "Advisor"]) expect(page).toContain(text);
    expect(destination(page, "Intake form")).toMatchObject({ versionId: "r2", kind: "RESOURCE", from: "worker-sops" });
    service.detail.mockResolvedValue({ ...detail, file: { filename: "intake.pdf", mime: "application/pdf" }, privateStorage: "NOT_CONFIGURED" });
    const unavailable = await render("knowledge-detail", { versionId: "r1" });
    expect(unavailable).toContain("Private file access is not configured"); expect(unavailable).not.toContain("Download intake.pdf");
  });
  it("distinguishes empty, filtered, end-of-list and unavailable states", async () => {
    service.list.mockResolvedValue({ ...list, records: [], nextCursor: null });
    expect(await render("worker-messages")).toContain("No messages yet");
    expect(await render("worker-messages", { priority: "HIGH" })).toContain("No matching messages");
    expect(await render("worker-messages", { cursor: "p2" })).toContain("No more messages");
    service.detail.mockRejectedValue(new AccessError("private reason"));
    const unavailable = await render("knowledge-detail", { versionId: "r1", from: "worker-messages", search: "Intake" });
    expect(unavailable).not.toContain("private reason"); expect(destination(unavailable, "Back to messages").search).toBe("Intake");
    expect(await render("knowledge-detail")).toContain("Content unavailable");
  });
  it("retains staff scope when changing read filter, paging and marking a record", async () => {
    const scope = { companyId: "c1", divisionId: "d1" };
    const page = await render("admin-notifications", { ...scope, read: "unread", cursor: "p2" });
    expect(destination(page, "Read")).toEqual({ ...scope, view: "admin-notifications", read: "read" });
    expect(destination(page, "Older notifications")).toMatchObject({ ...scope, read: "unread", cursor: "older" });
    expect(destination(page, "Newest notifications").cursor).toBeUndefined();
    expect(page).toContain('name="inbox" value="admin"'); expect(page).toContain('name="read" value="true"');
    expect(page).toContain('name="divisionId" value="d1"');
    service.notifications.mockResolvedValue({ records: [{ ...notification, readAt: stamp }], nextCursor: null });
    expect(await render("admin-notifications", scope)).toContain('name="read" value="false"');
    service.notifications.mockResolvedValue({ records: [], nextCursor: null });
    expect(await render("admin-notifications", { ...scope, read: "unread" })).toContain("You have no unread notifications.");
  });
});
