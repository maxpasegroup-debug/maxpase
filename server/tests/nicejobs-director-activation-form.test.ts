import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { JobsDirectorActivationForm } from "@client/app/sites/[site]/activate/jobs-director-form";

vi.mock("@server/view-actions/ssr-function", () => ({
  activateJobsDirectorAction: vi.fn(), verifyJobsDirectorEmailAction: vi.fn(), resendJobsDirectorMobileCodeAction: vi.fn()
}));

function renderInvite(emailOnly: boolean) {
  return renderToStaticMarkup(createElement(JobsDirectorActivationForm, {
    challengeId: "5ff89269-ceaa-47bd-b1cd-093258035edd", emailVerified: false, emailOnly, login: "/login"
  }));
}

it("submits the email code and chosen PIN together for an email-only invitation", () => {
  const html = renderInvite(true);
  expect(html).toContain("Six-digit email code");
  expect(html).toContain('name="method" value="email"');
  expect(html).toContain('name="pin"');
  expect(html).toContain('name="confirmPin"');
  expect(html).toContain("Verify email and activate");
});

it("opens standard staff invitations at the email verification step", () => {
  const html = renderInvite(false);
  expect(html).toContain("Verify email");
  expect(html).not.toContain('name="method"');
  expect(html).not.toContain('name="pin"');
});
