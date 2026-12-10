import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";
import { SetupPinForm } from "@client/app/sites/[site]/signup/setup-pin/setup-pin-form";
import { JobsVerificationForm } from "@client/app/sites/[site]/verify-email-form";
import { SignupProgress } from "@client/app/sites/[site]/signup/signup-progress";

vi.mock("@server/view-actions/ssr-function", () => ({
  jobsPhoneSignupAction: vi.fn(), jobsResendVerificationAction: vi.fn(), jobsChangeRecoveryEmailAction: vi.fn(),
  submitPinLogin: vi.fn(), submitPinRegistration: vi.fn(), finishRegistration: vi.fn(), submitEmailVerification: vi.fn(),
}));
const paths = { home: "/sites/jobs", login: "/sites/jobs/login", signup: "/sites/jobs/signup" };

it.each(["Your details", "Email", "PIN", "Terms"] as const)("marks only %s as the current signup stage", current => {
  const html = renderToStaticMarkup(h(SignupProgress, { current }));
  expect(html.match(/aria-current="step"/g)).toHaveLength(1);
  expect(html).toContain('aria-current="step">' + current + '</li>');
});

it("opens both signup modes on the name field", () => {
  for (const localPinSignup of [true, false]) {
    const html = renderToStaticMarkup(h(ApplicantPhoneSignupForm, { paths, localPinSignup }));
    expect(html).toContain('name="displayName"');
    expect(html).toContain('aria-current="step">Your details</li>');
  }
});

it("only offers editing for a pending registration and describes the email code", () => {
  const direct = renderToStaticMarkup(h(JobsVerificationForm, { paths }));
  expect(direct).toContain('name="email"');
  expect(direct).not.toContain(">Edit email<");
  const pending = renderToStaticMarkup(h(JobsVerificationForm, { paths, initialChallenge: "test-reference" }));
  expect(pending).toContain(">Edit email<");
  expect(pending).toContain('name="challengeId" value="test-reference"');
  expect(pending).toContain("The code and verification link expire in 10 minutes.");
});

it("shows delivery failure as an alert and selects the resend form", () => {
  const html = renderToStaticMarkup(h(JobsVerificationForm, { paths, deliveryError: "Request another email." }));
  expect(html).toContain('role="alert"');
  expect(html).toContain("Request another email.");
  expect(html).toContain('name="intent" value="resend"');
});

it("exposes PIN continuation as a form submit and keeps consent on the terms step", () => {
  const html = renderToStaticMarkup(h(SetupPinForm, { paths }));
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Continue/);
  expect(html).toContain('name="confirmPin"');
  expect(html).not.toContain('name="acceptLegal"');
});
