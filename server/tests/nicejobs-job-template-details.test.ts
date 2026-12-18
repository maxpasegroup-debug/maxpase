import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdminJobPosting } from "@client/app/app/nicejobs/admin-job-posting";
import { JobSetupPicker, type JobSetupSection } from "@client/app/app/nicejobs/job-setup-picker";
import { JobTemplateDetails } from "@server/views/app/nicejobs/job-template-details";
import { PostingMaterials } from "@server/views/app/nicejobs/posting-materials";
import { JobTemplateLibrary } from "@server/views/app/nicejobs/job-template-library";

vi.mock("@server/view-actions/ssr-function", () => ({niceJobsAction: vi.fn(), publishFutureChapters: vi.fn()}));
vi.mock("next/navigation", () => ({ useRouter: () => ({refresh: vi.fn()}) }));

it("opens an attached resource inline and keeps the file link tied to the posting and role", () => {
  const html = renderToStaticMarkup(createElement(PostingMaterials, {
    title: "Advisor", base: "/sites/jobs/admin", access: { jobVersion: "job-version", role: "advisor" },
    resources: [{ id: "attachment", kind: "library", category: "Training material", contentId: "guide", title: "Old title" }],
    library: [{ contentId: "guide", title: "Advisor guide", summary: "", purpose: "", body: "Start with an introduction.",
      steps: [], url: null, transcript: "", hasFile: true, mediaType: "PDF" }],
  }));
  expect(html).toContain("Advisor guide");
  expect(html).toContain("Start with an introduction.");
  expect(html).toContain("/sites/jobs/admin/content/attachment?jobVersion=job-version&amp;role=advisor");
  expect(html).not.toMatch(/content-management|knowledge-detail|Old title/);
});

it("arranges the full participant catalogue by role and shows the correct lesson deadline under Job postings", () => {
  const options = { companyId: "company", divisions: [], createIds: [], levelJobs: [],
    postingPublishIds: [], admissionProgrammes: [], readJobs: true };
  const chapter = {title: "Title", description: "Description"};
  const page = (canPublish: boolean, empty = false) => renderToStaticMarkup(createElement(JobTemplateLibrary, {
    base: "/admin", mode: "templates", query: { section: "levels", search: "unrelated", focusJob: "POST/B" }, jobs: null,
    href: changes => "/admin?" + new URLSearchParams(Object.entries(changes).filter((pair): pair is [string, string] => !!pair[1])),
    compose: false, options, canReadJobLevels: true, canReadVersions: true,
    levels: { canPublish, expected: null, welcome: chapter, chapters: [chapter, chapter], levelJobs: ["HIDDEN", "POST/B", "POST/A"],
      lessonDays: {"POST/A": 9}, jobChoices: empty ? [] : [
        { key: "POST/A", id: "v1", title: "Advisor", template: {code:"POST"} },
        { key: "POST/B", id: "v1", title: "Mentor", template: {code:"POST"} },
      ] },
  }));
  const html = page(true);
  expect(html).toContain("Job levels");
  expect(html).toContain("Version history");
  expect(html).not.toMatch(/Search job postings|HIDDEN|Journey and missions/);
  expect(html).toContain('id="selected-job"');
  expect(html).toContain('versionId=v1&amp;jobKey=POST%2FB&amp;fromLevels=1');
  expect(html).toMatch(/Level 1.*?Manage Mentor.*?Level 2.*?Manage Advisor/);
  expect(html.match(/name="orderedJob" value="[^"]+"/g)).toEqual(['name="orderedJob" value="POST/B"', 'name="orderedJob" value="POST/A"']);
  expect(html).toMatch(/<input(?=[^>]*name="lessonDays")(?=[^>]*value="9")(?=[^>]*min="1")/);
  expect(html).toContain("Move Mentor down");
  expect(html).toContain("Save changes");
  const readOnly = page(false);
  expect(readOnly).toContain("9 days");
  expect(readOnly).toContain("No deadline");
  expect(readOnly).not.toMatch(/Save changes|Move Mentor|name="lessonDays"/);
  expect(page(true, true)).toContain("No job levels yet");
});

it("opens a blank posting form and offers no job templates in the catalogue", () => {
  const area = { id: "area", name: "Career Hub", slug: "aira-career-hub" };
  const options = { companyId: "company", divisions: [area], createIds: [area.id], levelJobs: [],
    postingPublishIds: [], admissionProgrammes: [], readJobs: true };
  const page = (compose: boolean) => renderToStaticMarkup(createElement(JobTemplateLibrary, {
    base: "/admin", mode: "templates", query: {}, jobs: null, href: () => "/admin", compose, options,
  }));
  const posting = page(true);
  expect(posting).toContain("Posting details");
  expect(posting).toContain("Admission programmes");
  expect(posting).not.toMatch(/Start from a launch role|create-launch-draft|Academic Advisor|Defence Career Mentor/);
  const catalogue = page(false);
  expect(catalogue).toContain("Post a job");
  expect(catalogue).not.toMatch(/Catalogue setup|seed-opportunities/);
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

it("restores the completed-level requirement separately for each job in an admin draft", () => {
  const html = renderToStaticMarkup(createElement(AdminJobPosting, {
    base: "/sites/jobs/admin", postingKey: "draft", code: "CAMPUS", levelJobs: [null, "OTHER", null, "CAMPUS/two", null],
    divisions: [{ id: "area", name: "Campus" }], publishIds: ["area"],
    initial: { roles: [
      { id: "one", title: "Assistant", slots: 1, incentive: "Per session" },
      { id: "two", title: "Mentor", slots: 2, incentive: "Per session", minimumCompletedLevels: 3 },
    ] },
  }));
  expect(html).toMatch(/name="minimumCompletedLevels"[^>]*value="0"/);
  expect(html).toMatch(/name="minimumCompletedLevels"[^>]*value="3"/);
  expect(html).toContain("Enter 0 to allow first-time participants.");
  expect(html).not.toContain("Where this role appears");
  expect(html.match(/Levels needed to qualify/g)).toHaveLength(2);
  expect(html).toContain("Review posting");
  expect(html).not.toContain(">Publish job<");
});


it("keeps programme criteria and written qualifications without a hiring workflow", () => {
  const props = { base: "/sites/jobs/admin", postingKey: "draft", divisions: [{ id: "area", name: "Campus" }],
    publishIds: ["area"] };
  const render = (initial?: Parameters<typeof AdminJobPosting>[0]["initial"]) =>
    renderToStaticMarkup(createElement(AdminJobPosting, { ...props, initial }));
  expect(render()).not.toMatch(/offerMode|Offer process|submitted application|Review applications/i);
  expect(render()).toContain('name="matchHours"');
  expect(render({ programmeMatching: { education: "Diploma or ITI", minimumDailyMinutes: 90 } })).toContain("Available for at least 1.5 hours per day");
  expect(render({ matching: { education: "Diploma or ITI", minimumDailyMinutes: 60 } })).toContain("Available for at least 1 hour per day");
  const manual = render({ eligibility: "Portfolio review required" });
  expect(manual).not.toContain('name="offerMode"');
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
    options: { companyId: "company", divisions: [], createIds: [], levelJobs: [], postingPublishIds: [], admissionProgrammes: [], readJobs: true },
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
