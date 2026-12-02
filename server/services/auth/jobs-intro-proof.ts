import { SignJWT, jwtVerify } from "jose";
import { cookies } from "@server/http/context";
import { developmentPinSignup } from "./development-signup";
import { config } from "@server/config";

const cookieName = "nicejobs_intro_complete";
const issuer = "maxpase-os";
const audience = "nicejobs-introduction-completion";
export async function setJobsIntroCompletion(sessionId: string, languageCode: string, skipped = false, localPlayback = false) {
  const expires = new Date(Date.now() + 30 * 86400_000);
  const value = await new SignJWT({ sessionId, languageCode, skipped, localPlayback }).setProtectedHeader({ alg: "HS256" }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(Math.floor(expires.getTime() / 1000)).sign(new TextEncoder().encode(config.AUTH_SECRET));
  (await cookies()).set(cookieName, value, { httpOnly: true, secure: config.AUTH_COOKIE_SECURE, sameSite: "strict", path: "/", expires });
}
export async function hasJobsIntroCompletion() {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return false;
  try {
    const { payload } = await jwtVerify(value, new TextEncoder().encode(config.AUTH_SECRET), { issuer, audience, algorithms: ["HS256"] });
    return (!payload.localPlayback || process.env.NODE_ENV === "development") && (!payload.skipped || developmentPinSignup()) && typeof payload.sessionId === "string" && typeof payload.languageCode === "string";
  } catch { return false; }
}
export async function clearJobsIntroCompletion() { (await cookies()).delete(cookieName); }
