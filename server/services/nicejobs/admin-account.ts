// The designated NICEJOBS administrator identified by email. The environment variable
// can override the installation default while keeping production access explicit.
export const defaultNiceJobsAdminEmail = "nicejobs2025@gmail.com";

export function configuredNiceJobsAdminEmail() {
  return (process.env.NICEJOBS_ADMIN_EMAIL?.trim() || defaultNiceJobsAdminEmail).toLowerCase();
}

export function isConfiguredNiceJobsAdminEmail(email: string | null | undefined) {
  return !!email && email.trim().toLowerCase() === configuredNiceJobsAdminEmail();
}
