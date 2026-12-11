import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { ParticipantSearch } from "@server/views/app/nicejobs/participant-search";
import { NotificationCenter, notificationHref } from "@server/views/app/nicejobs/notification-center";
import { DiscoveryFilters } from "@server/views/app/nicejobs/discovery-layout";
vi.mock("server-only", () => ({}));
vi.mock(import("@server/services/nicejobs/participant-dashboard"), async original => ({
  ...await original(), participantDashboard: { ...((await original()).participantDashboard), search:vi.fn(), notificationPage:vi.fn() }
}));
const base="/sites/jobs/gateway";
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
  const html=renderToStaticMarkup(await NotificationCenter({userId:"fixture",href:base+"?view=notifications",read:"unread",cursor:"next+page",realm:"jobs",language:"en",timezone:"UTC"}));
  expect(html).toContain("view=notifications&amp;read=unread&amp;cursor=next%2Bpage");
  expect(html).not.toContain("No unread notifications");
  expect(notificationHref(base+"?view=notifications","read")).not.toContain("cursor");
});
it("keeps the assignment while resetting a library search",()=>{
  const html=renderToStaticMarkup(createElement(DiscoveryFilters,{base,view:"share-resources",label:"Find a resource",search:"brief",fields:{assignmentId:"role"},clearHref:base+"?view=share-resources&assignmentId=role"}));
  expect(html).toContain('name="assignmentId" value="role"');
  expect(html).toContain('href="'+base+'?view=share-resources&amp;assignmentId=role"');
});
