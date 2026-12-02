export const staffAccessPermission = "nicejobs.staff.access.manage";
export const staffRoleMembership = "nicejobs-staff-access";
export const niceJobsPortalAdminRole = "nicejobs-portal-admin";

export function protectedStaffPermission(permission: { key: string; scope: string }) {
  return permission.scope === "GLOBAL" || permission.key === "boss.access" || permission.key === staffAccessPermission;
}

export function operationalStaffRole(key: string, permissions: { permission: { key: string; scope: string } }[]) {
  return key.startsWith("nicejobs-") && key !== "nicejobs-director" && key !== niceJobsPortalAdminRole && !permissions.some(row => protectedStaffPermission(row.permission));
}
