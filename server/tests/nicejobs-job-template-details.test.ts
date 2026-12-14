import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdminJobPosting } from "@client/app/app/nicejobs/admin-job-posting";
import { JobTemplateDetails } from "@server/views/app/nicejobs/job-template-details";

vi.mock("@server/view-actions/ssr-function", () => ({niceJobsAction: vi.fn()}));

it("links only actionable publication checks to their setup editor", () => {
  type Props = Parameters<typeof JobTemplateDetails>[0];
  const date = new Date("2026-01-01T00:00:00Z");
  const detail: Props["detail"] = {
    version: {id:"v1", writeSequence:0, templateId:"job", number:1, title:"Advisor", description:null, engagement:"PART_TIME",
      context:null, configuration:null, status:"DRAFT", revision:0, publishedAt:null, createdAt:date, updatedAt:date, areas:[],
      template:{id:"job",code:"JOB-001",companyId:"company",productId:"product",status:"DRAFT",visibility:"PUBLIC",
        revision:0,publishedVersionId:null,createdAt:date,updatedAt:date,company:{id:"company",name:"Employer"}}},
    capabilities:{}, publicationIssues:["Select a manager"], setup:{required:true,ready:false,issues:["Select a manager"],items:[
      {key:"manager",title:"Responsible manager",target:"programme-setup",issues:["Select a manager"]},
      {key:"curriculum",title:"Curriculum",target:"training-setup",issues:[]},
    ]},
  };
  const page = (targets: string[]) => renderToStaticMarkup(createElement(JobTemplateDetails,{base:"/sites/jobs/admin",
    detail, section:"publication", backHref:"/gateway",versionsHref:"/gateway?jobId=job",
    sectionHref:(section,editor)=>"/gateway?section="+section+(editor ? "&editor="+editor+"#"+editor : ""),
    editors:null,actions:null,targets,canEdit:targets.length>0,
  }));
  const editable = page(["programme-setup"]);
  expect(editable).toContain('href="/gateway?section=setup&amp;editor=programme-setup#programme-setup"');
  expect(editable).not.toContain("editor=training-setup");
  expect(editable).toContain("Select a manager");
  expect(editable).toContain("<progress");
  expect(page([])).not.toContain("Review settings");
});

it("restores the application requirement separately for each job in an admin draft", () => {
  const html = renderToStaticMarkup(createElement(AdminJobPosting, {
    base: "/sites/jobs/admin", postingKey: "draft", code: "CAMPUS", levelJobs: [null, "OTHER", null, "CAMPUS/two", null],
    divisions: [{ id: "area", name: "Campus" }], publishIds: ["area"],
    initial: { roles: [
      { id: "one", title: "Assistant", slots: 1, incentive: "Per session" },
      { id: "two", title: "Mentor", slots: 2, incentive: "Per session", minimumCompletedLevels: 3 },
    ] },
  }));
  const choices = [...html.matchAll(/<select[^>]*name="minimumCompletedLevels"[^>]*>([\s\S]*?)<\/select>/g)].map(match => match[1]);
  expect(choices).toHaveLength(2);
  expect(choices[0]).toMatch(/<option value="0" selected="">Open to all participants/);
  expect(choices[1]).toMatch(/<option value="3" selected="">Requires 3 completed levels/);
  expect(choices[0]).toContain("Requires 5 completed levels");
  const destinations = [...html.matchAll(/Post this job to<select[^>]*>([\s\S]*?)<\/select>/g)].map(match => match[1]);
  expect(destinations).toHaveLength(2);
  expect(destinations[0]).toContain('value="0" selected="">Missions');
  expect(destinations[1]).toContain('value="4" selected="">Journey · Level 4');
  expect(destinations[0]).toContain("Journey · Level 2 (occupied)");
});
