export type JobsWorkspace = "admin" | "participant";
export const jobsAdminCookie = "nice_jobs_admin_session";
export const jobsWorkspaceHeader = "x-nicejobs-workspace";

// Both the web renderer and the API set this from the requested route.
export function jobsWorkspaceForPath(path: string): JobsWorkspace {
  return /^(?:\/sites\/jobs)?\/admin(?:\/|$)/.test(path) || path.startsWith("/api/jobs/admin/") ? "admin" : "participant";
}
