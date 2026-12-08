import { currentRegistrationStep, registrationApproved } from "../nicejobs/registration-access";
import { cookies, headers } from "@server/http/context";
import { config } from "@server/config";
import { authenticationService } from "@server/services/auth/service";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "./policy";
import type { PortalSite } from "./sites";
import { AccessError } from "@server/services/authorization/engine";
import { bossService } from "../group/boss-service";
import { jobsAdminCookie, jobsWorkspaceHeader, type JobsWorkspace } from "./jobs-workspace";

export async function requestJobsWorkspace(): Promise<JobsWorkspace> {
  return (await headers()).get(jobsWorkspaceHeader) === "admin" ? "admin" : "participant";
}

function cookieName(site: PortalSite, workspace: JobsWorkspace) {
  return site.id === "jobs" && workspace === "admin" ? jobsAdminCookie : site.cookie;
}

async function authorizeToken(site: PortalSite, token: string | undefined, workspace: JobsWorkspace, allowLegacyJobsActivation = false) {
  if (!token) return null;
  const session = await authenticationService.validate(token, config.AUTH_SECRET, site.id);
  if (!session || site.id === "jobs" && session.jobsWorkspace !== workspace) return null;
  if (session.needsJobsPinActivation && !allowLegacyJobsActivation) return null;
  try {
    const access = await requirePortalAccess(prisma, session.userId, site.id, site.id === "labs" && session.needsPinChange);
    if (workspace === "admin" && !access.directorAppointment) await bossService.authority(session.userId);
    return { session, access };
  } catch (e) { if (e instanceof AccessError) return null; throw e; }
}

export async function getAuthorizedPortalSession(site: PortalSite, allowLegacyJobsActivation = false, workspace: JobsWorkspace = "participant") {
  const authorized = await readPortalIdentity(site, allowLegacyJobsActivation, workspace);
  if (authorized && site.id === "jobs" && workspace === "participant") {
    if (!registrationApproved(await currentRegistrationStep(authorized.session.userId))) return null;
  }
  return authorized;
}

async function readPortalIdentity(site: PortalSite, allowActivation: boolean, workspace: JobsWorkspace) {
  const token = (await cookies()).get(cookieName(site, workspace))?.value;
  return authorizeToken(site, token, workspace, allowActivation);
}

// Only registration, credential setup and gateway routing can use a pending participant identity.
export async function getRegistrationIdentity(site: PortalSite, allowActivation = false) {
  if (site.id !== "jobs" || await requestJobsWorkspace() !== "participant") return null;
  return readPortalIdentity(site, allowActivation, "participant");
}
export async function getPortalSession(site: PortalSite, allowLegacyJobsActivation = false) {
  if (site.id === "jobs" && await requestJobsWorkspace() === "admin") return null;
  return (await getAuthorizedPortalSession(site, allowLegacyJobsActivation))?.session ?? null;
}
export async function getWorkspacePortalSession(site: PortalSite) {
  return (await getAuthorizedPortalSession(site, false, await requestJobsWorkspace()))?.session ?? null;
}
export async function getLegacyJobsAdmin(site: PortalSite) {
  const token = (await cookies()).get(site.cookie)?.value;
  if (site.id !== "jobs" || !token) return null;
  const authorized = await authorizeToken(site, token, "admin");
  return authorized?.session.legacyJobsWorkspace ? { token, session: authorized.session } : null;
}
export async function setPortalCookie(site: PortalSite, token: string, expires: Date, workspace: JobsWorkspace = "participant") {
  (await cookies()).set(cookieName(site, workspace), token, { httpOnly: true, secure: config.AUTH_COOKIE_SECURE, sameSite: "lax", path: "/", expires });
}
export async function revokePortalSession(site: PortalSite, workspace: JobsWorkspace = "participant") {
  const store = await cookies(), name = cookieName(site, workspace), token = store.get(name)?.value;
  if (token) await authenticationService.revoke(token, config.AUTH_SECRET, site.id, workspace);
  store.delete(name);
}
