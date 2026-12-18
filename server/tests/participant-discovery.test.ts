import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { ParticipantSearch } from "@server/views/app/nicejobs/participant-search";
import { NotificationCenter, NotificationRecord, notificationHref } from "@server/views/app/nicejobs/notification-center";
import { participantNotificationLinks } from "@server/services/nicejobs/participant-notifications";
import { prisma } from "@server/models/db";
import { DiscoveryFilters } from "@server/views/app/nicejobs/discovery-layout";
import { participantJobView } from "@client/lib/nicejobs-dashboard";
vi.mock("server-only", () => ({}));
vi.mock(import("@server/services/nicejobs/participant-dashboard"), async original => ({
  ...await original(), participantDashboard: { ...((await original()).participantDashboard), search:vi.fn(), notificationPage:vi.fn() }
}));
const base="/sites/jobs/gateway";
it("maps retired participant hiring links to levels without exposing application actions", () => {
  for (const view of ["my-applications", "apply", "opportunity-agreement", "opportunity-details", "job-space", "opportunities"]) {
    expect(participantJobView(view, {})).toBe("journey-map");
    expect(participantJobView(view, {reference:"old-record"})).toBe("level-details");
    expect(participantJobView(view, {job:"JOB-001"})).toBe("level-details");
  }
  expect(participantJobView("admission-tracker", {})).toBe("admission-tracker");
});
it("requires a level for live sessions, leads and marketing while keeping Get Help available everywhere", () => {
  for (const tool of ["job-details", "lessons", "live-sessions", "level-leads", "share-resources"]) {
    expect(participantJobView(tool, {})).toBe("journey-map");
    expect(participantJobView(tool, { list: "assigned" })).toBe("journey-map");
    expect(participantJobView("level-details", { tool })).toBe("journey-map");
    expect(participantJobView(tool, { job: "JOB-001" })).toBe("level-details");
    expect(participantJobView("level-details", { job: "JOB-001", tool })).toBe("level-details");
  }
  expect(participantJobView("worker-help", {})).toBe("worker-help");
  expect(participantJobView("level-details", { job: "JOB-001", tool: "worker-help" })).toBe("worker-help");
});
it("keeps the selected role and the search term when a different record source fails", async () => {
  vi.mocked(participantDashboard.search).mockResolvedValue({
    jobs:{status:"AVAILABLE",data:{records:[{id:"one",title:"Learner advisor",company:"Training studio"}],nextCursor:null}},
    learning:{status:"UNAVAILABLE",data:null},resources:null
  } as Awaited<ReturnType<typeof participantDashboard.search>>);
  const html=renderToStaticMarkup(await ParticipantSearch({base,worker:false,userId:"fixture",search:"Learner & support"}));
  expect(html).toContain("view=level-details&amp;versionId=one&amp;search=Learner+%26+support");
  expect(html).toContain('href="'+base+'?view=search&amp;search=Learner+%26+support"');
  expect(html).toContain("Marketing Kit");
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

it("keeps old learning links in the participant’s levels", () => {
  for (const view of ["missions", "training-resources", "worker-training", "my-onboarding", "mission-details", "practice-room"]) {
    expect(participantJobView(view, {})).toBe("journey-map");
    expect(participantJobView(view, { job: "JOB-001" })).toBe("level-details");
  }
  expect(participantJobView("training-resources", { application: "old", material: "guide" })).toBe("level-details");
  expect(participantJobView("mission-details", { task: "owned-task" })).toBe("level-details");
  expect(participantJobView("training-management", {})).toBe("training-management");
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
    expect(lookup).toHaveBeenCalledWith({where:{id:{in:["application-b"]},creatorUserId:"participant"},select:{id:true,reference:true}});
    expect(targets.map(item => item.destination)).toEqual([
      "?view=level-details&reference=public-b", "?view=level-details&task=task%2F1", undefined
    ]);
    const html = renderToStaticMarkup(createElement(NotificationRecord, {
      id:"two",title:"Training activity",read:false,href:base+targets[0].destination,children:createElement("button",null,"Mark read")
    }));
    expect(html).toContain('href="'+base+'?view=level-details&amp;reference=public-b"');
    expect(html).toMatch(/Training activity<\/a>[\s\S]*<button>Mark read<\/button>/);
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
    expect(notice.destination).toBe("?view=level-details&reference=public-ref");
    expect(reminders.mock.calls[0][0]?.where).toMatchObject({ recipientUserId:"participant" });
    expect(enrollments.mock.calls[0][0]?.where).toMatchObject({ application:{creatorUserId:"participant"} });
  } finally { reminders.mockRestore(); enrollments.mockRestore(); }
});
