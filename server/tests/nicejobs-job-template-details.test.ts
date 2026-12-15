import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdminJobPosting } from "@client/app/app/nicejobs/admin-job-posting";
import { JobSetupPicker, type JobSetupSection } from "@client/app/app/nicejobs/job-setup-picker";
import { JobTemplateDetails } from "@server/views/app/nicejobs/job-template-details";
import { JobTemplateLibrary } from "@server/views/app/nicejobs/job-template-library";

vi.mock("@server/view-actions/ssr-function", () => ({niceJobsAction: vi.fn()}));

it("offers first drafts alongside the posting form only for available launch roles", () => {
  type Props = Parameters<typeof JobTemplateLibrary>[0];
  const area = { id: "area", name: "Career Hub", slug: "aira-career-hub" };
  const options: Props["options"] = { companyId: "company", divisions: [area], createIds: [area.id], levelJobs: [],
    postingPublishIds: [], offerIssueIds: [], readJobs: true, canCreate: true, canSeed: false, canSeedOpportunities: false };
  const page = (launchDrafts: Props["launchDrafts"]) => renderToStaticMarkup(createElement(JobTemplateLibrary, {
    base: "/admin", mode: "templates", query: {}, jobs: null, href: () => "/admin?view=templates", compose: true, options, launchDrafts,
  }));
  const initial = page([{code: "JOB-DCM", title: "Defence Career Mentor", areas: [area]}]);
  expect(initial).toContain("Create Defence Career Mentor draft");
  expect(initial).toContain('name="divisionIds" value="area"');
  expect(initial).toContain("Posting details");
  expect(page([])).not.toContain("Start from a launch role");
});

it.each([
  [undefined, "Title field"],
  ["training-setup", "Training fields"],
  ["unavailable-section", "Title field"],
])("opens the requested available editor or defaults to job details (%s)", (initialEditor, expected) => {
  const sections: JobSetupSection[] = [
    {id: "job-basics", group: "Posting", label: "Job details", content: "Title field"},
    {id: "training-setup", group: "Training", label: "Training and readiness", content: "Training fields"},
  ];
  const page = renderToStaticMarkup(createElement(JobSetupPicker, {sections, initialEditor}));
  expect(page).toContain(expected);
  expect(page).not.toContain(expected === "Title field" ? "Training fields" : "Title field");
  expect(page).toContain('<optgroup label="Training">');
  expect(page).not.toContain("unavailable-section");
});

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
    divisions: [{ id: "area", name: "Campus" }], publishIds: ["area"], offerIssueIds: ["area"],
    initial: { roles: [
      { id: "one", title: "Assistant", slots: 1, incentive: "Per session" },
      { id: "two", title: "Mentor", slots: 2, incentive: "Per session", minimumCompletedLevels: 3 },
    ] },
  }));
  expect(html).toMatch(/name="minimumCompletedLevels"[^>]*value="0"/);
  expect(html).toMatch(/name="minimumCompletedLevels"[^>]*value="3"/);
  expect(html).toContain('value="0" selected="">No completed levels required');
  expect(html).toContain('value="3" selected="">3 completed levels');
  expect(html).toContain('value="0" selected="">Missions');
  expect(html).toContain('value="4" selected="">Journey · Level 4');
  expect(html).toContain("Level 2 (occupied)");
  expect(html.match(/Where this role appears/g)).toHaveLength(2);
  expect(html.match(/Levels needed to qualify/g)).toHaveLength(2);
  expect(html).toContain("Review posting");
  expect(html).not.toContain(">Publish job<");
});


it("shows automatic matching criteria and preserves written qualifications on older drafts", () => {
  const props = { base: "/sites/jobs/admin", postingKey: "draft", divisions: [{ id: "area", name: "Campus" }],
    publishIds: ["area"], offerIssueIds: ["area"] };
  const render = (initial?: Parameters<typeof AdminJobPosting>[0]["initial"]) =>
    renderToStaticMarkup(createElement(AdminJobPosting, { ...props, initial }));
  expect(render()).toContain('value="automatic" selected=""');
  expect(render({ matching: { education: "Diploma or ITI", minimumDailyMinutes: 60 } })).toContain("Available for at least 1 hour per day");
  const manual = render({ eligibility: "Portfolio review required" });
  expect(manual).toContain('value="application" selected=""');
  expect(manual).toContain("Portfolio review required");
  expect(manual).not.toContain('name="matchHours"');
});

it("keeps a published version tied to its results page and offers a return to the first page", () => {
  const date = new Date("2026-12-10T00:00:00Z");
  const job = {
    id: "version", writeSequence: 0, templateId: "job", number: 2, title: "Academic advisor", description: null,
    engagement: "PART_TIME", context: null, configuration: null, status: "PUBLISHED", revision: 1,
    publishedAt: date, createdAt: date, updatedAt: date, areas: [],
    template: { id: "job", code: "JOB-001", companyId: "company", productId: "product", status: "PUBLISHED", visibility: "PUBLIC",
      revision: 1, publishedVersionId: "version", createdAt: date, updatedAt: date, company: { id: "company", name: "Employer" } },
  };
  const html = renderToStaticMarkup(createElement(JobTemplateLibrary, {
    mode: "published", base: "/admin", compose: false, query: { cursor: "page-two" }, jobs: { records: [job], nextCursor: null },
    options: { companyId: "company", divisions: [], createIds: [], levelJobs: [], postingPublishIds: [], offerIssueIds: [], readJobs: true,
      canCreate: false, canSeed: false, canSeedOpportunities: false },
    href: changes => {
      const query = new URLSearchParams({ view: "published" });
      for (const [key, value] of Object.entries(changes)) if (value) query.set(key, value);
      return "/admin?" + query;
    }
  }));
  expect(html).toContain('href="/admin?view=published&amp;versionId=version&amp;cursor=page-two"');
  expect(html).toContain("<h1>Published opportunities</h1>");
  expect(html).toMatch(/aria-current="page"[^>]*>Published<\/a>/);
  expect(html).toContain("First page");
});
