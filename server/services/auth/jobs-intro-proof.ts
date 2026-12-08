import { SignJWT, jwtVerify } from "jose";
import { cookies } from "@server/http/context";
import { config } from "@server/config";
import type { NiceJobsRegistration } from "@prisma/client";

export type RegistrationIntroduction = Pick<NiceJobsRegistration, "introSessionId" | "introLanguage" | "introCompletedAt">;

const cookieName = "nicejobs_intro_complete";
const issuer = "maxpase-os";
const audience = "nicejobs-introduction-completion";
export async function setJobsIntroCompletion(sessionId: string | null, languageCode: string | null, skipped = false, localPlayback = false) {
  const expires = new Date(Date.now() + 30 * 86400_000);
  const value = await new SignJWT({ sessionId, languageCode, skipped, localPlayback }).setProtectedHeader({ alg: "HS256" }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(Math.floor(expires.getTime() / 1000)).sign(new TextEncoder().encode(config.AUTH_SECRET));
  (await cookies()).set(cookieName, value, { httpOnly: true, secure: config.AUTH_COOKIE_SECURE, sameSite: "strict", path: "/", expires });
}
export async function readJobsIntroCompletion(): Promise<RegistrationIntroduction | null> {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return null;
  try {
    const { payload } = await jwtVerify(value, new TextEncoder().encode(config.AUTH_SECRET), { issuer, audience, algorithms: ["HS256"] });
    if ((payload.localPlayback && process.env.NODE_ENV !== "development") || !payload.iat) return null;
    const skipped = payload.skipped === true;
    if (skipped && payload.sessionId === null && payload.languageCode === null) {
      return { introSessionId: null, introLanguage: null, introCompletedAt: null };
    }
    if (typeof payload.sessionId !== "string" || typeof payload.languageCode !== "string") return null;
    return { introSessionId: payload.sessionId, introLanguage: payload.languageCode, introCompletedAt: skipped ? null : new Date(payload.iat * 1000) };
  } catch { return null; }
}
export async function hasJobsIntroCompletion() { return !!await readJobsIntroCompletion(); }
export async function clearJobsIntroCompletion() { (await cookies()).delete(cookieName); }
