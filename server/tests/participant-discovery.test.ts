import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { ParticipantSearch } from "@server/views/app/nicejobs/participant-search";
import { NotificationCenter, NotificationRecord, notificationHref } from "@server/views/app/nicejobs/notification-center";
import { participantNotificationLinks } from "@server/services/nicejobs/participant-notifications";
import { prisma } from "@server/models/db";
import { DiscoveryFilters } from "@server/views/app/nicejobs/discovery-layout";
import { DemoAssignments } from "@server/views/app/nicejobs/demo-opportunity-hub";
import { seedScenario, type ScenarioId } from "@demo/scenarios";
vi.mock("server-only", () => ({}));
vi.mock(import("@server/services/nicejobs/participant-dashboard"), async original => ({
  ...await original(), participantDashboard: { ...((await original()).participantDashboard), search:vi.fn(), notificationPage:vi.fn() }
}));
const base="/sites/jobs/gateway";
it("opens agreements for the participant’s accepted demo roles", () => {
  const render = (scenario: ScenarioId) => renderToStaticMarkup(createElement(DemoAssignments, {
    base, query: {}, view: "my-applications", revision: 1, state: seedScenario(scenario),
  }));
  expect(render("new")).toContain("You have no accepted assignments yet.");
  const both = render("both-active");
  for (const level of ["level-2", "level-3"]) {
    expect(both).toContain('href="' + base + '?view=opportunity-agreement&amp;level=' + level + '"');
  }
});
it("keeps the selected role and the search term when a different record source fails", async () => {
  vi.mocked(participantDashboard.search).mockResolvedValue({
    jobs:{status:"AVAILABLE",data:{records:[{id:"one",title:"Learner advisor",company:"Training studio"}],nextCursor:null}},
    learning:{status:"UNAVAILABLE",data:null},resources:null
  } as Awaited<ReturnType<typeof participantDashboard.search>>);
  const html=renderToStaticMarkup(await ParticipantSearch({base,worker:false,userId:"fixture",search:"Learner & support"}));
  expect(html).toContain("view=opportunity-details&amp;versionId=one&amp;search=Learner+%26+support");
  expect(html).toContain('href="'+base+'?view=search&amp;search=Learner+%26+support"');
  expect(html).toContain("after worker activation");
});
it("preserves the inbox filter and page when retrying",async()=>{
  vi.mocked(participantDashboard.notificationPage).mockResolvedValue({status:"UNAVAILABLE",data:null});
  const html=renderToStaticMarkup(await NotificationCenter({userId:"fixture",base,read:"unread",cursor:"next+page",realm:"jobs",language:"en",timezone:"UTC"}));
  expect(html).toContain("view=notifications&amp;read=unread&amp;cursor=next%2Bpage");
  expect(html).not.toContain("No unread notifications");
  expect(notificationHref(base+"?view=notifications","read")).not.toContain("cursor");
});
it("keeps the assignment while resetting a library search",()=>{
  const html=renderToStaticMarkup(createElement(DiscoveryFilters,{base,view:"share-resources",label:"Find a resource",search:"brief",fields:{assignmentId:"role"},clearHref:base+"?view=share-resources&assignmentId=role"}));
  expect(html).toContain('name="assignmentId" value="role"');
  expect(html).toContain('href="'+base+'?view=share-resources&amp;assignmentId=role"');
});

it("opens the matching orientation, training or work record from an existing notification", async () => {
  const lookup = vi.spyOn(prisma.niceJobsApplication, "findMany").mockResolvedValue([
    {id:"application-a",reference:"public-a"}, {id:"application-b",reference:"public-b"}
  ] as Awaited<ReturnType<typeof prisma.niceJobsApplication.findMany>>);
  try {
    const targets = await participantNotificationLinks("participant", [
      {id:"one",resourceType:"NICE_JOBS_APPLICATION",resourceId:"application-a",title:"Orientation invitation"},
      {id:"two",resourceType:"NICE_JOBS_APPLICATION",resourceId:"application-b",type:"NICE_JOBS_ONBOARDING"},
      {id:"three",resourceType:"TASK",resourceId:"task/1"},
      {id:"four",resourceType:"NICE_JOBS_APPLICATION",resourceId:"unavailable"},
      {id:"five",resourceType:"ORGANIZATION",resourceId:"org"}
    ]);
    expect(lookup).toHaveBeenCalledWith({where:{id:{in:["application-a","application-b","unavailable"]},creatorUserId:"participant"},select:{id:true,reference:true}});
    expect(targets.map(item => item.destination)).toEqual([
      "?view=my-applications&reference=public-a#application-orientation",
      "?view=my-onboarding&reference=public-b", "?view=mission-details&task=task%2F1", undefined, undefined
    ]);
    const html = renderToStaticMarkup(createElement(NotificationRecord, {
      id:"one",title:"Orientation invitation",read:false,href:base+targets[0].destination,children:createElement("button",null,"Mark read")
    }));
    expect(html).toContain('href="'+base+'?view=my-applications&amp;reference=public-a#application-orientation"');
    expect(html).toMatch(/Orientation invitation<\/a>[\s\S]*<button>Mark read<\/button>/);
  } finally { lookup.mockRestore(); }
});

it("opens a scheduled training reminder using the recipient’s application reference", async () => {
  const reminders = vi.spyOn(prisma.reminder, "findMany").mockResolvedValue([
    { id: "reminder-id", reference: "nicejobs-training:enrollment-id:event" }
  ] as Awaited<ReturnType<typeof prisma.reminder.findMany>>);
  const enrollments = vi.spyOn(prisma.niceJobsOnboarding, "findMany");
  try {
    enrollments.mockResolvedValue([{ id: "enrollment-id", application: { reference: "public-ref" } }] as unknown as Awaited<ReturnType<typeof prisma.niceJobsOnboarding.findMany>>);
    const [notice] = await participantNotificationLinks("participant", [
      { id:"notice", type:"REMINDER", resourceType:"ORGANIZATION", resourceId:"division", reference:"reminder:reminder-id" }
    ]);
    expect(notice.destination).toBe("?view=my-onboarding&reference=public-ref");
    expect(reminders.mock.calls[0][0]?.where).toMatchObject({ recipientUserId:"participant" });
    expect(enrollments.mock.calls[0][0]?.where).toMatchObject({ application:{creatorUserId:"participant"} });
  } finally { reminders.mockRestore(); enrollments.mockRestore(); }
});
