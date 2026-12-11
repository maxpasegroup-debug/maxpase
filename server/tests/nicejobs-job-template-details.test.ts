import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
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
