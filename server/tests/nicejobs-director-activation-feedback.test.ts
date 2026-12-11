import { afterEach, expect, it, vi } from "vitest";
import { resendJobsDirectorMobileCodeAction, verifyJobsDirectorEmailAction } from "@server/controllers/forms/director-activation";
import { DirectorMobileDeliveryError, niceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { JobsSmsUnavailable } from "@server/services/auth/nicejobs-sms";
import { AccessError } from "@server/services/authorization/engine";

vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({}) }));
afterEach(() => vi.restoreAllMocks());

it("keeps an invalid email code on the email step", async () => {
  vi.spyOn(niceJobsDirectorInvite, "verifyEmail").mockRejectedValue(new AccessError("Invalid or expired appointment code"));
  expect(await verifyJobsDirectorEmailAction({}, new FormData())).toEqual({ error: "Invalid or expired appointment code" });
});

it("lets an invited director retry delivery after successful email verification", async () => {
  vi.spyOn(niceJobsDirectorInvite, "verifyEmail").mockRejectedValue(new DirectorMobileDeliveryError("Email verified", { cause: new JobsSmsUnavailable() }));
  expect(await verifyJobsDirectorEmailAction({}, new FormData())).toMatchObject({ emailVerified: true, error: expect.stringContaining("mobile code") });
});

it("keeps the current mobile challenge during cooldown and clears it when replacement delivery fails", async () => {
  const send = vi.spyOn(niceJobsDirectorInvite, "resendPhone");
  send.mockRejectedValueOnce(new AccessError("Wait before requesting another mobile code"));
  const cooldown = await resendJobsDirectorMobileCodeAction({}, new FormData());
  expect(cooldown.error).toContain("Wait");
  expect(cooldown.phoneChallengeId).toBeUndefined();
  send.mockRejectedValueOnce(new JobsSmsUnavailable());
  expect(await resendJobsDirectorMobileCodeAction({}, new FormData())).toMatchObject({ emailVerified: true, phoneChallengeId: null });
});
