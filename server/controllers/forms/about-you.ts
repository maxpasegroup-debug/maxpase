import { redirect } from "@server/http/context";
import { z, ZodError } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession, getRegistrationIdentity } from "@server/services/portals/session";
import { registrationService } from "@server/services/nicejobs/registration";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import {
  consumeSecurityBudget,
  securityKey,
  RateLimitError,
} from "@server/services/security/rate-limit";
import {
  failureReason,
  safeDiagnostic,
} from "@server/services/security/diagnostics";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";

export type AboutYouActionState = { message?: string; error?: string; revision?: number };
export async function saveAboutYou(
  _state: AboutYouActionState,
  form: FormData,
): Promise<AboutYouActionState> {
  const { site, paths } = await requestPortal("jobs", true);
  const registration = form.get("mode") === "REGISTRATION";
  const session = registration ? (await getRegistrationIdentity(site))?.session : await getPortalSession(site);
  if (!session) redirect(paths.login);
  const onboarding = form.get("mode") === "ONBOARDING";
  try {
    await consumeSecurityBudget(
      securityKey("nicejobs:profile:about-you", session.userId),
      10,
      60,
    );
    if (registration) {
      const revision = z.string().regex(/^\d+$/).transform(Number).parse(form.get("revision"));
      const submit = form.get("intent") !== "draft";
      const draft = Object.fromEntries(["aboutYou", "age", "education", "location", "minutes", "experience"].map(key => [key, form.get(key)]));
      const next = await registrationService.save(session.userId, revision, draft, form.get("consent"), submit);
      if (!submit) return { revision: next, message: "Draft saved. You can return to this application later." };
    } else if (onboarding) {
      const keys = [
        "age",
        "education",
        "location",
        "minutes",
        "experience",
        "consent",
      ];
      await candidateAboutYou.save(
        session.userId,
        form.get("aboutYou"),
        Object.fromEntries(keys.map((key) => [key, form.get(key)])),
      );
    } else await candidateAboutYou.save(session.userId, form.get("aboutYou"));
  } catch (error) {
    if (error instanceof ZodError)
      return { error: "Check your answers and confirm the application terms." };
    if (error instanceof RateLimitError) return { error: error.message };
    if (error instanceof NiceJobsError) return { error: error.message };
    if (error instanceof AccessError)
      return { error: "Your Nice Jobs profile cannot be updated right now." };
    const code =
      error && typeof error === "object" && "code" in error
        ? error.code
        : undefined;
    const prismaCode =
      typeof code === "string" && /^P\d{4}$/.test(code) ? code : undefined;
    safeDiagnostic("operation_failed", undefined, {
      stage: "profile_save",
      reason: failureReason(error, "profile_save"),
      prismaCode,
    });
    return { error: "We couldn’t save your profile. Please try again in a few minutes." };
  }
  if (registration) redirect(paths.signup + "/complete");
  if (onboarding) {
    const reference = z.uuid().safeParse(form.get("returnApplication")).data;
    redirect(
      reference
        ? `${paths.gateway}?view=my-applications&reference=${reference}`
        : `${paths.signup}/next`,
    );
  }
  return { message: "Your profile has been updated." };
}
