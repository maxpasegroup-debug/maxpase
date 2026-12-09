import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BookOpen, UsersRound } from "lucide-react";
import { expect, it } from "vitest";
import { AdminSectionNavigation, AdminTrainingNavigation } from "@server/views/app/nicejobs/admin-section-navigation";

const base = "/sites/jobs/admin";
it("keeps the workforce destination active on a worker record and carries only the workspace scope", () => {
  const html = renderToStaticMarkup(createElement(AdminSectionNavigation, {
    base, label: "Workforce management", query: { view: "worker-detail", companyId: "company", divisionId: "area", assignmentId: "old-worker", search: "old-search" },
    adminViews: ["active-workforce"], sections: [
      { key: "active-workforce", label: "Workforce", Icon: UsersRound }, { key: "content-management", label: "Content", Icon: BookOpen },
    ],
  }));
  expect(html).toContain('aria-current="page"');
  expect(html).toContain("view=active-workforce&amp;companyId=company&amp;divisionId=area");
  expect(html).not.toMatch(/old-worker|old-search|view=content-management/);
});

it("keeps training links on their own pages when leaving a filtered review queue", () => {
  const html = renderToStaticMarkup(createElement(AdminTrainingNavigation, {
    base, query: { view: "my-reviews", divisionId: "area", status: "OVERDUE", reference: "old-enrollment" },
    adminViews: ["training-management", "my-reviews"],
  }));
  expect(html).toContain('aria-label="Training workspaces"');
  expect(html).toContain("view=training-management&amp;divisionId=area");
  expect(html).not.toMatch(/old-enrollment|OVERDUE|view=applications|view=onboarding/);
});
