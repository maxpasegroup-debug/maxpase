import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { createKnowledgeService } from "@server/services/nicejobs/knowledge";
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
