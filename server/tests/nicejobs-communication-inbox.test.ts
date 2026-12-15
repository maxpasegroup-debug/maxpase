import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { createKnowledgeService } from "@server/services/nicejobs/knowledge";
import { MessageRecipients } from "@client/app/app/nicejobs/message-recipients";
import { CommunicationInbox } from "@server/views/app/nicejobs/communication-inbox";

vi.mock("@server/services/nicejobs/employee", () => ({
  createEmployeeService: () => ({internal: {boundary: async () => ({
    company: {id: "company"}, timezone: "UTC", ctx: {
      organizationIds: () => ["division"], nodes: [{id:"division", parentId:"company"}],
    },
  })}}),
}));

it("finds published message text and paginates by last update within the authorized organization", async () => {
  const row = { id: "message", status: "PUBLISHED", title: "Orientation", summary: "", body: null, expiresAt: null,
    audience: "DIVISION", visibility: "WORKER", organizationId: "division", updatedAt: new Date("2026-01-05"),
    priority: "HIGH", requiredAck: true, communicationTemplate: { body: "Meet in\n  Room 3." } };
  const findMany = vi.fn().mockResolvedValue([row, { ...row, id:"next" }]);
  const service = createKnowledgeService({ $transaction: (read: (db:unknown)=>unknown) => read({niceJobsKnowledgeVersion:{findMany}}) } as unknown as PrismaClient);
  const list = await service.list("reader", {management:true, kind:"COMMUNICATION", organizationId:"division",
    search:"Room", after:"previous", priority:"HIGH", limit:1});
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    cursor: {id:"previous"}, skip:1, take:2, orderBy:[{updatedAt:"desc"}, {id:"desc"}],
    where: { AND: expect.arrayContaining([
      expect.objectContaining({content:{companyId:"company", kind:"COMMUNICATION"}, organizationId:{in:["division"]}}),
      {organizationId:"division"}, {priority:"HIGH"},
      {OR:expect.arrayContaining([{communicationTemplate:{is:{body:{contains:"Room"}}}}])},
    ]) },
  }));
  expect(list.nextCursor).toBe("message");
  expect(list.records[0]).toHaveProperty("preview","Meet in Room 3.");
  expect(list.records[0]).not.toHaveProperty("communicationTemplate");

  const html = renderToStaticMarkup(createElement(CommunicationInbox, {
    list, base:"/admin", href:(params={}) => "/admin?" + new URLSearchParams(Object.entries(params).filter((p): p is [string,string] => Boolean(p[1]))),
    organizations:[{id:"division",name:"Career Hub"}], scope:{view:"admin-communications",companyId:"company"},
    filters:{status:"PUBLISHED",search:"Room",priority:"HIGH"}, canCreate:false,
  }));
  expect(html).toContain("Meet in Room 3.");
  expect(html).toContain("Division-wide · Career Hub · Acknowledgement required · High priority");
  expect(html).toContain("priority=HIGH&amp;cursor=message");
  expect(html).toContain('aria-current="page"');
  expect(html).not.toContain("New message");
});

const directory = {
  companyId:"company", registrationDivisionId:"north", registered:[{id:"user1",name:"New applicant"}], organizations:[{id:"company",name:"Employer"},{id:"north",name:"North team"},{id:"south",name:"South team"}],
  jobs:[{id:"j1",name:"Advisor",divisionIds:["north"]},{id:"j2",name:"Mentor",divisionIds:["south"]}],
  workers:[{id:"w1",name:"Anne · Advisor",divisionId:"north"},{id:"w2",name:"Sam · Mentor",divisionId:"south"}],
  managers:[], jobVersions:[], resources:[], tasks:[], sops:[], workLeads:[], workFollowups:[],
};
function audienceScreen(values:Record<string,string>, scope?:string) {
  return renderToStaticMarkup(createElement(MessageRecipients, {choices:directory, values, base:"/admin", scope, update:()=>{}}));
}

it("separates the four recipient types and restores job and individual targets within their division", () => {
  const job = audienceScreen({audience:"JOB",organizationId:"north",jobId:"j1"});
  for (const label of ["Company","Division","Specific job","Registered participant","Job participant"]) expect(job).toContain(label);
  expect(job).toContain("Advisor");
  expect(job).not.toContain("Mentor");
  const individual = audienceScreen({audience:"ASSIGNMENT",organizationId:"south",assignmentId:"w2"});
  expect(individual).toContain("Sam · Mentor");
  expect(individual).not.toContain("Anne · Advisor");
  const registered = audienceScreen({audience:"REGISTERED_USER",organizationId:"north",recipientUserId:"user1"});
  expect(registered).toContain("New applicant");
  expect(registered).not.toContain("Sam · Mentor");
});

it("keeps a division-scoped compose link within that division", () => {
  const scoped = audienceScreen({audience:"DIVISION",organizationId:"north"},"north");
  expect(scoped).toContain("North team");
  expect(scoped).not.toContain("South team");
  expect(scoped).not.toContain('value="COMPANY"');
});
