import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WorkforceDirectory } from "@server/views/app/nicejobs/workforce-directory";

type Props = ComponentProps<typeof WorkforceDirectory>;
const list: Props["list"] = { company: "Example", companyId: "company", records: [], nextCursor: null, canFilterBlockers: false, canFilterOverdue: false };
const base: Props = {
  list, filters: {}, choices: { company: { id: "company", name: "Example" }, divisions: [], jobs: [], managers: [], truncated: false },
  base: "/admin", href: changes => "/admin?" + new URLSearchParams(Object.entries(changes).filter((pair): pair is [string, string] => !!pair[1])).toString(),
  hasCursor: false, navigation: null,
};
const render = (props: Partial<Props>) => renderToStaticMarkup(createElement(WorkforceDirectory, { ...base, ...props }));

it("distinguishes an empty directory from a filtered search and respects available filter permissions", () => {
  const empty = render({ registrationsHref: "/admin?view=registered-participants" });
  expect(empty).toContain("No workforce assignments yet");
  expect(empty).toContain("View registered participants");
  const filtered = render({ filters: { status: "ACTIVE", search: "Sample" } });
  expect(filtered).toContain("No matching participants");
  expect(filtered).toContain("Clear filters");
  expect(filtered).not.toMatch(/View registered participants|value="BLOCKED"|value="OVERDUE"/);
});

it("retains assignment links, activity availability, and pagination", () => {
  const html = render({ list: { ...list, nextCursor: "next", canFilterBlockers: true, records: [{
    id: "work", name: "Example Participant", title: "Advisor", version: 1, company: "Example", division: "Learning", divisionId: "division",
    manager: null, status: "ACTIVE", lifecycle: "ACTIVE", startDate: null, revision: 1,
    readinessBacked: false, canManage: false, leadCounts: null, overdueTasks: null, openBlockers: 0, workingTasks: 2,
  }] } });
  expect(html).toContain('href="/admin?view=worker-detail&amp;assignmentId=work"');
  expect(html).toContain('href="/admin?cursor=next"');
  expect(html).toContain('value="BLOCKED"');
  expect(html).toContain("Direct assignment");
  expect(html).toMatch(/Overdue tasks<\/dt><dd>Unavailable/);
  expect(html).toMatch(/Open blockers<\/dt><dd>0/);
  expect(html).not.toContain("Assigned leads");
});
