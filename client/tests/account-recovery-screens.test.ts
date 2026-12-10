import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { JobsPhoneAuthForm } from "@client/app/sites/[site]/phone-auth-form";
import { JobsEmailAuthForm } from "@client/app/sites/[site]/email-auth-form";
import { JobsActivatePinForm } from "@client/app/sites/[site]/activate-pin-form";
import { PasswordField } from "@client/app/sites/jobs-ui/password-field";

const form = vi.hoisted(() => ({ state: {} as Record<string, unknown>, pending: false, action: vi.fn(), submit: vi.fn() }));
vi.mock("@client/app/sites/jobs-ui/account-submission", () => ({ useAccountForm: () => form, signInWithPin: vi.fn() }));
vi.mock("@server/view-actions/ssr-function", () => ({ jobsPinResetAction: vi.fn(), jobsEmailLoginAction: vi.fn(), jobsPasswordResetAction: vi.fn(), jobsActivatePinAction: vi.fn() }));
const paths = { home: "/sites/jobs", login: "/sites/jobs/login", signup: "/sites/jobs/signup" };
beforeEach(() => { form.state = {}; form.pending = false; });

it.each([
  [JobsPhoneAuthForm, true, "Request a new code"],
  [JobsEmailAuthForm, true, "Start again or request a new code"],
  [JobsEmailAuthForm, false, "Start again or request a new code"],
] as const)("keeps verification and restart on the intended account route for case %#", (component, reset, restartLabel) => {
  form.state = { challengeId: "test-reference" };
  const html = renderToStaticMarkup(createElement(component, { paths, reset }));
  expect(html).toContain('name="challengeId" value="test-reference"');
  expect(html.toLowerCase()).toContain('autocomplete="one-time-code"');
  expect(html).toContain("The code expires in 10 minutes");
  expect(html).toContain(restartLabel + "</button>");
});

it("leads from a successful PIN reset back to sign-in", () => {
  form.state = { complete: true, message: "PIN changed." };
  const html = renderToStaticMarkup(createElement(JobsPhoneAuthForm, { paths, reset: true }));
  expect(html).toContain("Sign in with your new PIN");
  expect(html).not.toContain("Enter your registered email address");
  expect(html).not.toContain('name="email"');
});

it("gives the confirmation field its mismatch message", () => {
  const html = renderToStaticMarkup(createElement(PasswordField, { name: "confirmPassword", label: "Confirm new password", error: "Passwords do not match." }));
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain("Passwords do not match.");
  expect(html).toContain('aria-describedby=');
});

it("disables the phone activation form during submission", () => {
  form.pending = true;
  const html = renderToStaticMarkup(createElement(JobsActivatePinForm, { paths }));
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('<fieldset disabled=""');
  expect(html).toContain("Saving...");
});
