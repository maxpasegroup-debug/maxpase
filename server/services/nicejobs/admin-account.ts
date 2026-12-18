// The designated NICEJOBS platform owner for Railway deployments. Keep this separate
// from the general invitation CLI email so production owner access is explicit.
export const defaultNiceJobsRailwayOwnerEmail = "nicejobs2025@gmail.com";

export function configuredNiceJobsRailwayOwnerEmail() {
  return (process.env.NICEJOBS_RAILWAY_OWNER_EMAIL?.trim() || defaultNiceJobsRailwayOwnerEmail).toLowerCase();
}

export function isConfiguredNiceJobsRailwayOwnerEmail(email: string | null | undefined) {
  return !!email && email.trim().toLowerCase() === configuredNiceJobsRailwayOwnerEmail();
}
