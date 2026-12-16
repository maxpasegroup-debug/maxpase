import { approvalOrigin, permissionPanel, RailwayApprovalError, railwayOrigin, railwaySettings } from "@server/services/auth/railway-approval";
import { AccessError } from "@server/services/authorization/engine";
import { adminPermissions } from "@server/services/nicejobs/admin-permissions";
import { getAuthorizedPortalSession } from "@server/services/portals/session";
import { siteById } from "@server/services/portals/sites";
import { consumeSecurityBudget, RateLimitError, securityKey } from "@server/services/security/rate-limit";

const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: noStore });
}
async function actor(request: Request) {
  if (request.headers.get("host") !== new URL(approvalOrigin).host || !railwaySettings()) throw new AccessError("Railway approval is unavailable here.");
  const identity = await getAuthorizedPortalSession(siteById("jobs")!, false, "admin");
  if (!identity?.access.directorAppointment) throw new AccessError("Sign in to the existing NICEJOBS admin account.");
  return identity.session;
}

export async function start(request: Request) {
  try {
    const { userId, sessionId } = await actor(request);
    await consumeSecurityBudget(securityKey("railway-admin-approval", userId), 10, 600);
    return Response.json({ url: await adminPermissions.startRailway(userId, sessionId) }, { headers: noStore });
  } catch (error) {
    if (error instanceof RateLimitError) return errorResponse("Too many attempts. Try again in ten minutes.", 429);
    return errorResponse(error instanceof AccessError ? error.message : "Could not start Railway approval. Reload and try again.", 403);
  }
}

export async function callback(request: Request) {
  let result = "failed";
  try {
    const { userId, sessionId } = await actor(request);
    const query = new URL(request.url).searchParams;
    if (query.has("error")) result = query.get("error") === "access_denied" ? "cancelled" : "failed";
    else {
      if (query.has("iss") && query.get("iss") !== railwayOrigin) throw new AccessError("Invalid issuer");
      await adminPermissions.verifyRailway(userId, sessionId, query.get("state") ?? "", query.get("code") ?? "");
      result = "review";
    }
  } catch (error) {
    if (error instanceof RailwayApprovalError) result = error.reason;
  }
  return new Response(null, { status: 303, headers: { ...noStore, Location: permissionPanel + "?railway=" + result } });
}

export async function confirm(request: Request) {
  try {
    const { userId, sessionId } = await actor(request);
    if (request.headers.get("x-nicejobs-approval") !== "confirm-including-finance") return errorResponse("Confirm the grant including Finance.", 400);
    await adminPermissions.confirmRailway(userId, sessionId);
    return Response.json({ granted: true }, { headers: noStore });
  } catch {
    return errorResponse("This approval expired or the account changed. Reload Admin permissions to check its status.", 409);
  }
}
