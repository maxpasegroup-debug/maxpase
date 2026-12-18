import { describe, expect, it } from "vitest";
import { matchesControlWorkspace, niceJobsControlGroups, niceJobsControlGroup, niceJobsControlHref, isNiceJobsControlView, niceJobsControlRecordHref, resolveControlWorkspace } from "@client/lib/nicejobs-control-navigation";
import { workforcePermissions } from "@server/services/authorization/registry";
import { adminWorkAreas } from "@client/lib/admin-work-areas";
import { automationProvenance } from "@server/services/nicejobs/automation-provenance";

describe("Nice Jobs focused management navigation", () => {
  it("puts each permitted workspace in one work area and preserves its scope", () => {
    const groups = niceJobsControlGroups.map(group => ({ ...group, entries: group.entries.map(([view, label]) => ({ view, label })) }));
    const areas = adminWorkAreas(groups, "/admin", {
      view: "applications", reference: "old-application", versionId: "old-job", cursor: "old",
      companyId: "company", divisionId: "division",
    });
    const destinations = areas.flatMap(area => area.entries);
    const retired = ["onboarding", "my-reviews", "training-management", "content-management"];
    expect(destinations.map(item => item.view).sort()).toEqual(groups.flatMap(group =>
      group.entries.map(item => item.view).filter(view => !retired.includes(view))).sort());
    for (const entry of destinations) {
      const url = new URL(entry.href, "https://nicejobs.online");
      expect(url.pathname).toBe("/admin/workspaces/" + entry.view);
      expect([...url.searchParams]).toEqual([["companyId", "company"], ["divisionId", "division"]]);
    }
    expect(areas.find(area => area.key === "jobs")?.entries.map(entry => entry.view)).toEqual(expect.arrayContaining(["applications", "programme-management"]));
    expect(areas.find(area => area.key === "settings")?.entries.map(entry => entry.view)).toContain("admin-audit");
    expect(areas.some(area => area.key === "learning" || area.key === "resources")).toBe(false);
    expect(areas.find(area => area.key === "settings")?.entries.map(entry => entry.view)).toContain("intro-video");
    expect(areas.find(area => area.key === "people")?.entries.map(entry => entry.view)).toContain("admin-communications");
    for (const term of ["training", "resources", "content library", "practice reviews", "OJT"]) {
      const results = areas.flatMap(area => area.entries.filter(entry => matchesControlWorkspace(area.label, entry, term)));
      expect(results.map(entry => entry.view)).toEqual(["templates"]);
    }
    expect(destinations.find(item => item.view === "templates")?.href).toBe("/admin/workspaces/templates?companyId=company&divisionId=division");
    const limited = adminWorkAreas([{ key: "admissions", label: "Admissions", entries: [{ view: "applications", label: "Applications and offers" }] }], "/admin", {});
    expect(limited.map(area => [area.key, area.entries.map(item => item.view)])).toEqual([["jobs", ["applications"]]]);
    expect(matchesControlWorkspace(limited[0].label, limited[0].entries[0], "admissions")).toBe(true);
  });
  it("finds the level builder and participant assignment by the words staff use", () => {
    const entries = niceJobsControlGroups.flatMap(group => group.entries.map(([view, label]) => ({ group: group.label, view, label })));
    const results = (query: string) => entries.filter(entry => matchesControlWorkspace(entry.group, entry, query)).map(entry => entry.view);
    expect(results("mission & task builder")).toContain("programme-management");
    expect(results("set up launch jobs")).toEqual(["templates"]);
    expect(results("reorder journey levels")).toEqual(["templates"]);
    expect(results("lesson deadline")).toEqual(["templates"]);
    expect(results("admission verification")).toEqual(["templates"]);
    expect(results("programme admissions")).toContain("templates");
    expect(matchesControlWorkspace("Earnings & payouts", { view: "finance-exceptions", label: "Reconciliation exceptions" }, "admissions")).toBe(false);
    expect(results("assign small job")).toContain("active-workforce");
    expect(results("payout")).not.toContain("programme-management");
  });
  it("opens an allowed landing page and enforces each registered workspace independently", () => {
    const payouts = { key: "incentives", entries: [{ view: "finance-payouts" }] };
    const office = { key: "office", entries: [{ view: "office-admin" }] };
    const resolve = (view?: string) => resolveControlWorkspace([payouts], view, "office-admin");
    expect(resolve()?.view).toBe("finance-payouts");
    expect(resolveControlWorkspace([payouts, office], undefined, "office-admin")?.view).toBe("office-admin");
    expect(resolve("finance-payouts")?.current).toBe(payouts);
    expect(resolve("finance-adjustments")).toBeNull();
    expect(resolve("office-admin")).toBeNull();
    expect(resolve("unlisted")).toBeNull();
    expect(resolveControlWorkspace([], undefined, "office-admin")).toBeNull();
    expect(niceJobsControlGroup("constructor")).toBeNull();
    expect(resolve("finance-statement")?.current).toBe(payouts);
    expect(resolve("worker-detail")).toBeNull();
  });
  it("groups existing lifecycle work in nine sections without manufacturing capabilities", () => {
    expect(niceJobsControlGroups.map(g => g.label)).toEqual(["Office Admin", "Organization directory", "Products & Programmes", "Resources", "Opportunities", "Incentives", "Participants", "Admissions", "Reports"]);
    for (const g of niceJobsControlGroups) for (const [, , ...permissions] of g.entries) {
      for (const permission of permissions) expect(workforcePermissions.some(p => p.key === permission)).toBe(true);
    }
    expect(niceJobsControlGroup("founder-companies")).toBe("companies");
    expect(niceJobsControlGroup("founder-programmes")).toBe("programmes");
    expect(niceJobsControlGroup("content-management")).toBe("resources");
    expect(niceJobsControlGroup("worker-detail")).toBe("participants");
    expect(niceJobsControlGroup("finance-incentive-detail")).toBe("incentives");
    expect(niceJobsControlGroup("automation-detail")).toBe("reports");
    expect(niceJobsControlGroup("admissions")).toBeNull();
    expect(niceJobsControlGroup("job-setup")).toBeNull();
    expect(isNiceJobsControlView("job-setup", {})).toBe(true);
    expect(niceJobsControlGroups.find(group => group.key === "opportunities")?.entries[0][0]).toBe("templates");
    for (const participant of ["my-day", "my-work", "worker-reports", "worker-wallet", "worker-resources", "worker-help", "my-onboarding", "my-applications"]) expect(niceJobsControlGroup(participant)).toBeNull();
    expect(isNiceJobsControlView("lead-detail", {})).toBe(false);
    expect(isNiceJobsControlView("lead-detail", { control: "boss" })).toBe(true);
    expect(isNiceJobsControlView("knowledge-detail", {})).toBe(false);
    expect(isNiceJobsControlView("knowledge-detail", { management: "true" })).toBe(true);
    expect(isNiceJobsControlView("work-sops", {})).toBe(false);
  });
  it("retains company and division without leaking record IDs or stale filters across sections", () => {
    const href = niceJobsControlHref("/sites/jobs/gateway", "applications", { companyId: "company", divisionId: "division", assignmentId: "private-worker", status: "ACTIVE", cursor: "old-page", view: "worker-detail", actorUserId: "forged" });
    expect(href).toBe("/sites/jobs/gateway?view=applications&companyId=company&divisionId=division");
    expect(niceJobsControlHref("/app/nicejobs", "finance-wallets", { divisionId: ["forged", "scope"] })).toBe("/app/nicejobs?view=finance-wallets");
    expect(niceJobsControlRecordHref("/sites/jobs/gateway", "/app/nicejobs?view=lead-detail&leadId=source&divisionId=division", "company")).toBe("/sites/jobs/gateway?view=lead-detail&leadId=source&divisionId=division&companyId=company&control=boss");
    expect(niceJobsControlRecordHref("/sites/jobs/gateway", "https://outside.invalid/redirect", "company")).toBeNull();
    expect(niceJobsControlRecordHref("/sites/jobs/gateway", "/app/communications", "company")).toBeNull();
  });
});
describe("Recorded automation execution authority", () => {
  const data = { resultId: "result", processorUserId: "human-processor", ownerUserId: "rule-owner", action: "NOTIFY_OWNER", requiredPermission: "notification.generate", workflowVersionId: "published-version" };
  it("separates processor from rule owner, binds the result and hides account IDs without user-read authority", () => {
    expect(automationProvenance(JSON.stringify(data), "result", "published-version", true)).toMatchObject({ processorUserId: "human-processor", ownerUserId: "rule-owner" });
    expect(automationProvenance(JSON.stringify(data), "result", "published-version", false)).toMatchObject({ processorUserId: null, ownerUserId: null, action: "NOTIFY_OWNER" });
    expect(automationProvenance(JSON.stringify(data), "altered", "published-version", true)).toBeNull();
    expect(automationProvenance(JSON.stringify(data), "result", "altered", true)).toBeNull();
  });
  it("does not invent authority for legacy, malformed or high-impact execution evidence", () => {
    expect(automationProvenance('{"resultId":"result"}', "result", null, true)).toBeNull();
    expect(automationProvenance("not-json", null, null, true)).toBeNull();
    expect(automationProvenance(JSON.stringify({ ...data, action: "ISSUE_OFFER" }), "result", "published-version", true)).toBeNull();
  });
});
