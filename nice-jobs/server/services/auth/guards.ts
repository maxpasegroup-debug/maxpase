import { redirect } from "@server/http/context";
import { getSession } from "@server/services/auth/session";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { headers } from "@server/http/context";
import { validateActionOrigin } from "@server/services/security/origin";

export async function requireSession() {
  const requestHeaders = await headers();
  if (requestHeaders.has("origin")) validateActionOrigin(requestHeaders.get("origin"), requestHeaders.get("host"), process.env.APP_ORIGIN);
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
  return session;
}
