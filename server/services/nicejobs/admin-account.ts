// The designated NICEJOBS administrator for Railway deployments. Keep this separate
// from the general invitation CLI email so production owner access is explicit.
export const defaultNiceJobsRailwayAdminEmail = "nicejobs2025@gmail.com";

export function configuredNiceJobsRailwayAdminEmail() {
  return (process.env.NICEJOBS_RAILWAY_ADMIN_EMAIL?.trim() || defaultNiceJobsRailwayAdminEmail).toLowerCase();
}

export function isConfiguredNiceJobsRailwayAdminEmail(email: string | null | undefined) {
  return !!email && email.trim().toLowerCase() === configuredNiceJobsRailwayAdminEmail();
}
