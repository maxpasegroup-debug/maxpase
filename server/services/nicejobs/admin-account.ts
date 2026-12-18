// The designated NICEJOBS platform owner account. Keep this separate from the
// general invitation CLI email so full owner access is explicit.
export const defaultNiceJobsPlatformOwnerEmail = "nicejobs2025@gmail.com";

export function configuredNiceJobsPlatformOwnerEmail() {
  return (process.env.NICEJOBS_PLATFORM_OWNER_EMAIL?.trim() || defaultNiceJobsPlatformOwnerEmail).toLowerCase();
}

export function isConfiguredNiceJobsPlatformOwnerEmail(email: string | null | undefined) {
  return !!email && email.trim().toLowerCase() === configuredNiceJobsPlatformOwnerEmail();
}
