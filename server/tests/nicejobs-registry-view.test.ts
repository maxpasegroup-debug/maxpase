import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CompanyRegistry } from "@server/views/app/nicejobs/registry-workspace";
import { ProductRegistry } from "@client/app/app/nicejobs/product-registry";

vi.mock("@server/view-actions/ssr-function", () => ({ updateRegistryDetails: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

it("distinguishes restricted programmes from an empty catalogue and shows only authorized workspace links", () => {
  const render = (programmes: [] | null, setupHref?: string) => renderToStaticMarkup(createElement(ProductRegistry, {
    company: "Career Hub", data: { products: [], programmes }, setupHref,
  }));
  const restricted = render(null);
  expect(restricted).toContain("Programme read access is required");
  expect(restricted).not.toContain("No programmes are available");
  expect(restricted).not.toContain("Set up launch jobs");
  const empty = render([], "/sites/jobs/gateway?view=job-setup");
  expect(empty).toContain("No programmes are available");
  expect(empty).toContain("Set up launch jobs");
});

it("offers editing independently for the company and each visible brand", () => {
  const data: Parameters<typeof CompanyRegistry>[0]["data"] = {
    company: "Partner company", companyId: "company", canCreateBrand: false,
    profile: { displayName: "Partner company", legalName: "Partner company Ltd", shortName: null, companyType: null,
      country: null, region: null, description: null, expected: "company-version", canEdit: false },
    brands: [
      { id: "one", name: "Career Hub", status: "ACTIVE", expected: "first-version", canEdit: true, description: "Student services", website: "https://career.example" },
      { id: "two", name: "Other brand", status: "ACTIVE", expected: "second-version", canEdit: false, description: null, website: "javascript:alert(1)" },
    ],
  };
  const page = () => renderToStaticMarkup(createElement(CompanyRegistry, { data, realm: "jobs" }));
  const first = page();
  expect(first).not.toContain("Edit company details");
  expect(first).not.toContain("Add brand");
  expect(first).toContain("Partner company Ltd");
  expect(first).toContain("Edit brand details for Career Hub");
  expect(first).not.toContain("Edit brand details for Other brand");
  expect(first).toContain('href="https://career.example"');
  expect(first).not.toContain('href="javascript:');
  const companyEditable = { ...data, profile: { ...data.profile!, canEdit: true } };
  expect(renderToStaticMarkup(createElement(CompanyRegistry, { data: companyEditable, realm: "jobs" }))).toContain("Edit company details");
  const emptyRegistry = { ...data, brands: [], canCreateBrand: true };
  expect(renderToStaticMarkup(createElement(CompanyRegistry, { data: emptyRegistry, realm: "jobs" }))).toContain("Add brand");
});
