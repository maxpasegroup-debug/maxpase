import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CompanyRegistry } from "@server/views/app/nicejobs/registry-workspace";
import { ProductRegistry } from "@client/app/app/nicejobs/product-registry";

vi.mock("@server/view-actions/ssr-function", () => ({ updateRegistryDetails: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

it("distinguishes restricted programmes from an empty catalogue and shows only authorized workspace links", () => {
  const render = (programmes: [] | null, postingsHref?: string, realm = "jobs") => renderToStaticMarkup(createElement(ProductRegistry, {
    realm, company: "Career Hub", data: { products: [], programmes }, postingsHref,
  }));
  const restricted = render(null);
  expect(restricted).toContain("Programme read access is required");
  expect(restricted).not.toContain("No programmes are available");
  expect(restricted).not.toContain("Job postings");
  const empty = render([], "/sites/jobs/admin?view=templates");
  expect(empty).toContain("No programmes are available");
  expect(empty).not.toContain("Related workspaces");
  expect(render([], "/control?view=templates", "corporate")).toContain('href="/control?view=templates"');
});

it("offers editing independently for the company and each visible brand", () => {
  const data: Parameters<typeof CompanyRegistry>[0]["data"] = {
    divisions: [{ id: "division", name: "Studio operations", expected: "division-version", canDelete: true, required: false }], canCreateDivision: false, independentCompanies: [], canManageIndependent: false,
    recipientGroups: { canManage: false, companyWide: false, divisions: [], groups: [] }, company: "Partner company", companyId: "company", canCreateBrand: false,
    profile: { displayName: "Partner company", legalName: "Partner company Ltd", shortName: null, companyType: null,
      country: null, region: null, description: null, expected: "company-version", canEdit: false },
    brands: [
      { id: "one", name: "Career Hub", status: "ACTIVE", expected: "first-version", canEdit: true, canDelete: true, description: "Student services", website: "https://career.example" },
      { id: "two", name: "Other brand", status: "ACTIVE", expected: "second-version", canEdit: false, canDelete: false, description: null, website: "javascript:alert(1)" },
    ],
  };
  const page = (selected: string, records = data) => renderToStaticMarkup(createElement(CompanyRegistry, {
    data: records, realm: "jobs", base: "/sites/jobs/admin", selected,
  }));
  const first = page("companies");
  expect(first).not.toContain("Create company");
  expect(page("companies", { ...data, canManageIndependent: true })).toContain("Create company");
  expect(page("divisions")).toContain("Studio operations");
  expect(page("divisions")).toContain("Operating units within Partner company");
  expect(page("divisions")).not.toContain("Create division");
  expect(page("divisions", { ...data, canCreateDivision: true })).toContain("Create division");
  expect(page("audiences")).toContain("Message recipient groups");
  const brands = page("brands");
  expect(first).not.toContain("Edit company details");
  expect(first).not.toContain("Add brand");
  expect(first).toContain("Partner company Ltd");
  expect(brands).toContain("Edit brand details for Career Hub");
  expect(brands).toContain("Delete brand Career Hub");
  expect(brands).not.toContain("Delete brand Other brand");
  expect(page("divisions")).toContain("Delete division Studio operations");
  expect(page("brands", { ...data, brands: [{ ...data.brands[0], status: "ARCHIVED" }] })).not.toContain("Delete brand Career Hub");
  expect(brands).not.toContain("Edit brand details for Other brand");
  expect(brands).toContain('href="https://career.example"');
  expect(brands).not.toContain('href="javascript:');
  const companyEditable = { ...data, profile: { ...data.profile!, canEdit: true } };
  expect(page("companies", companyEditable)).toContain("Edit company details");
  const emptyRegistry = { ...data, brands: [], canCreateBrand: true };
  expect(page("brands", emptyRegistry)).toContain("Add brand");
});
