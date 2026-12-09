export const accountActions = {
  DEACTIVATE: { label: "Deactivate account", history: "Deactivated", status: "SUSPENDED", event: "nicejobs.account.deactivated" },
  REACTIVATE: { label: "Reactivate account", history: "Reactivated", status: "ACTIVE", event: "nicejobs.account.reactivated" },
  DELETE: { label: "Delete account", history: "Deleted", status: "ARCHIVED", event: "nicejobs.account.deleted" },
} as const;

export type AccountAction = keyof typeof accountActions;
export type AccountStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED" | "ARCHIVED";

export const accountStatusLabels: Record<AccountStatus, string> = {
  ACTIVE: "Active", INACTIVE: "Inactive", SUSPENDED: "Deactivated", ARCHIVED: "Deleted",
};

export function availableAccountActions(status: AccountStatus): AccountAction[] {
  if (status === "ACTIVE") return ["DEACTIVATE", "DELETE"];
  if (status === "SUSPENDED") return ["REACTIVATE", "DELETE"];
  return [];
}
