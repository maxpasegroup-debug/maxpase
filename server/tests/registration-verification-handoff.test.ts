import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import VerifyEmail from "@server/views/sites/[site]/verify-email/page";
import { jobsPhoneSignupAction } from "@server/view-actions/portal";

const { submit, portal } = vi.hoisted(() => ({ submit: vi.fn(), portal: vi.fn() }));
vi.mock("@server/services/auth/jobs-registration-proof", () => ({ pendingRegistrationChallenge: () => "original-signup-challenge" }));
vi.mock("@server/view-actions/ssr-function", () => ({
  jobsChangeRecoveryEmailAction: vi.fn(), jobsResendVerificationAction: vi.fn(), submitEmailVerification: vi.fn(),
  submitPinLogin: vi.fn(), submitPinRegistration: vi.fn(), finishRegistration: vi.fn(),
}));
vi.mock("@server/view-actions/submit-form", () => ({ submitForm: submit, sendForm: vi.fn() }));
vi.mock("@server/services/portals/request", () => ({ requestPortal: portal }));
beforeEach(() => { vi.resetAllMocks(); });

it.each([
  ["/sites/jobs/login", false, "/sites/jobs/verify-email"],
  ["/login", false, "/verify-email"],
  ["/sites/jobs/login", true, "/sites/jobs/verify-email?delivery=retry"],
] as const)("opens verification after signup for case %#", async (login, failedDelivery, destination) => {
  const data = new FormData();
  submit.mockResolvedValue({ pendingVerification: true, error: failedDelivery ? "Could not deliver" : undefined });
  portal.mockResolvedValue({ paths: { login } });
  await expect(jobsPhoneSignupAction({}, data)).rejects.toMatchObject({ digest: expect.stringContaining(";" + destination + ";") });
  expect(submit).toHaveBeenCalledWith("portal/jobs-phone-signup", data);
});

it("keeps a validation error on the signup form", async () => {
  const state = { error: "Check the email address." };
  submit.mockResolvedValue(state);
  expect(await jobsPhoneSignupAction({}, new FormData())).toEqual(state);
  expect(portal).not.toHaveBeenCalled();
});

it.each([undefined, "retry", "resent"] as const)("restores the appropriate verification form for delivery state %s", async delivery => {
  portal.mockResolvedValue({ site: { id: "jobs" }, paths: { login: "/login", signup: "/signup", home: "/" } });
  const page = await VerifyEmail({ params: Promise.resolve({ site: "jobs" }), searchParams: Promise.resolve({ delivery }) });
  const html = renderToStaticMarkup(page);
  if (delivery === "resent") {
    expect(html).toContain('name="email"');
    expect(html).toContain('name="code"');
    expect(html).not.toContain("original-signup-challenge");
  } else if (delivery === "retry") {
    expect(html).toContain('name="nationalNumber"');
    expect(html).toContain('role="alert"');
  } else {
    expect(html).toContain('value="original-signup-challenge"');
  }
});
