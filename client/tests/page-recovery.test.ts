import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import PageError from "@client/app/error";
import GatewayError from "@client/app/sites/[site]/gateway/error";
import RegistrationError from "@client/app/sites/[site]/signup/error";
import WorkspaceError from "@client/app/app/nicejobs/error";
import { PageRecovery } from "@client/components/ui/page-recovery";

it.each([
  ["This page couldn’t load", "Refresh page", createElement(PageError)],
  ["Your workspace couldn’t load", "Try again", createElement(GatewayError, { retry() {} })],
  ["Registration couldn’t load", "Try again", createElement(RegistrationError, { retry() {} })],
  ["NICEJOBS couldn’t load", "Try again", createElement(WorkspaceError, { retry() {} })],
] as const)("renders the recovery message and keyboard action for %s", (title, action, view) => {
  const html = renderToStaticMarkup(view);
  expect(html).toContain('role="alert"');
  expect(html).toContain(title);
  expect(html).toMatch(/<button\b[^>]*type="button"/);
  expect(html).toContain(action);
});

it("keeps the supplied recovery destination for an admin navigation error", () => {
  const html = renderToStaticMarkup(createElement(PageRecovery, {
    title: "Opportunity filter unavailable", message: "Choose another opportunity.",
    actionLabel: "Show all opportunities", href: "/admin?view=office-admin",
  }));
  expect(html).toContain('href="/admin?view=office-admin"');
  expect(html).toContain("Show all opportunities");
  expect(html).not.toContain("<button");
});
