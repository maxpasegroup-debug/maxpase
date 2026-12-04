import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Signup from "@server/views/sites/[site]/signup/page";
import SetupPin from "@server/views/sites/[site]/signup/setup-pin/page";
import WelcomeTutorial from "@server/views/sites/[site]/signup/introduction/page";
import RegistrationComplete from "@server/views/sites/[site]/signup/complete/page";
import { AccountWelcome } from "@client/app/sites/jobs-ui/account-welcome";
import Landing from "@server/views/sites/[site]/page";
import { Introduction } from "@client/app/sites/jobs-ui/start-now";
import { StartNow } from "@client/app/sites/jobs-ui/account-drawer";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";
import { SetupPinForm } from "@client/app/sites/[site]/signup/setup-pin/setup-pin-form";

const { progress, session, candidate } = vi.hoisted(() => ({ progress: vi.fn(), session: vi.fn(), candidate: vi.fn() }));
const paths = { home: "/sites/jobs", login: "/sites/jobs/login", signup: "/sites/jobs/signup", gateway: "/sites/jobs/gateway" };
vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths }) }));
vi.mock("@server/services/portals/session", () => ({ getPortalSession: session }));
vi.mock("@server/models/db", () => ({ prisma: { user: { findUnique: candidate } } }));
vi.mock("@server/services/nicejobs/candidate-about-you", () => ({ candidateAboutYou: { readOnboardingProgress: progress } }));
vi.mock("@server/view-actions/ssr-function", () => ({ submitPinLogin: vi.fn(), submitPinRegistration: vi.fn(), finishRegistration: vi.fn(), acknowledgeWelcomeIntroduction: vi.fn(), introductionCatalog: vi.fn(), jobsPhoneSignupAction: vi.fn(), startIntroduction: vi.fn(), updateIntroduction: vi.fn() }));
const params = Promise.resolve({ site: "jobs" });
const route = (intro?: string) => ({ params, searchParams: Promise.resolve({ intro }) });
const redirectedTo = (path: string) => ({ digest: expect.stringContaining(";" + path + ";") });

describe("registration and welcome introduction", () => {
  afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

  it.each([
    ["development", "true", true], ["development", "false", false], ["production", "true", false],
  ] as const)("opens registration first in %s with the OTP test flag set to %s", async (mode, flag, expected) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", flag);
    for (const query of [route(), route("1")]) {
      const page = await Signup(query);
      expect(page.type).toBe(ApplicantPhoneSignupForm);
      expect(page.props.localPinSignup).toBe(expected);
      expect(renderToString(page)).toContain('name="displayName"');
    }
    expect(progress).not.toHaveBeenCalled();
  });

  it("sends Start Now and bookmarked landing introductions to registration", async () => {
    expect(renderToString(createElement(StartNow, { signup: paths.signup }))).toContain('href="/sites/jobs/signup"');
    await expect(Landing(route("1"))).rejects.toMatchObject(redirectedTo(paths.signup));
  });

  it("keeps the tutorial behind registration and PIN setup", async () => {
    session.mockResolvedValueOnce(null);
    await expect(WelcomeTutorial(route())).rejects.toMatchObject(redirectedTo(paths.signup));
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: true });
    await expect(WelcomeTutorial(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/setup-pin"));
    candidate.mockResolvedValue({ jobsPhone: "+12025550147" });
    expect((await SetupPin(route("1"))).type).toBe(SetupPinForm);
    expect(progress).not.toHaveBeenCalled();
  });

  it("shows the tutorial before the welcome page for a registered applicant", async () => {
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: false });
    progress.mockResolvedValue({ introductionPending: true });
    await expect(RegistrationComplete(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/introduction"));
    const page = await WelcomeTutorial(route());
    expect(page.type).toBe(Introduction);
    const html = renderToString(page);
    expect(html).not.toMatch(/>(?:Replay|Skip(?: introduction)?)</);
    expect(html).toContain("Play introduction");
    for (const code of ["en", "ml", "ta", "hi", "kn"]) expect(html).toContain('value="' + code + '"');
  });

  it("opens the welcome page after the tutorial has been acknowledged", async () => {
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: false });
    progress.mockResolvedValue({ introductionPending: false });
    await expect(WelcomeTutorial(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/complete"));
    expect((await RegistrationComplete(route())).type).toBe(AccountWelcome);
  });
});
