import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createFutureChapters, defaultChapters } from "@server/services/nicejobs/future-chapters";

const { scope } = vi.hoisted(() => ({ scope: vi.fn() }));
vi.mock("@server/services/nicejobs/employee", () => ({createEmployeeService: () => ({internal:{boundary:scope}})}));

function fixture(allowed:boolean) {
  const requireAccess = vi.fn(async (key:string) => { if (key === "nicejobs.job.publish" && !allowed) throw new Error("Denied"); });
  scope.mockResolvedValue({company:{id:"co"},product:{division:{id:"division"}},ctx:{requireAccess,decide:async () => ({allowed})}});
  const settings = { findFirst:vi.fn().mockResolvedValue(null),findUnique:vi.fn().mockResolvedValue(null),updateMany:vi.fn().mockResolvedValue({count:1}),create:vi.fn() };
  const audit = vi.fn();
  const db = {$transaction:vi.fn(async fn => fn({niceJobsPortalSetting:settings,auditEvent:{create:audit}}))} as unknown as PrismaClient;
  return {service:createFutureChapters(db),settings,audit,requireAccess};
}
describe("future chapter publication",() => {
  it("reads two coming-soon teasers without granting publication rights",async () => {
    const f=fixture(false);
    expect(await f.service.read("candidate")).toMatchObject({chapters:defaultChapters,canPublish:false});
    await expect(f.service.publish("candidate",{expected:null,chapters:defaultChapters})).rejects.toThrow("Denied");
    expect(f.settings.create).not.toHaveBeenCalled();
  });
  it("persists and audits only editorial fields and rejects a stale revision",async () => {
    const f=fixture(true), input={expected:null,chapters:defaultChapters};
    await f.service.publish("publisher",input);
    expect(f.requireAccess).toHaveBeenCalledWith("nicejobs.job.publish",{organizationId:"division"});
    expect(f.settings.create).toHaveBeenCalledWith({data:{id:"nice-jobs",companyId:"co",updatedByUserId:"publisher",futureChapters:JSON.stringify(defaultChapters)}});
    expect(f.audit).toHaveBeenCalledTimes(1);
    f.settings.findUnique.mockResolvedValue({companyId:"co",updatedAt:new Date(),futureChapters:null});
    await expect(f.service.publish("publisher",input)).rejects.toThrow("Reload");
    await expect(f.service.publish("publisher",{...input,chapters:[{...defaultChapters[0],payout:100},defaultChapters[1]]})).rejects.toThrow();
    expect(f.audit).toHaveBeenCalledTimes(1);
  });
});
