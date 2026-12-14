export const journeyLevelCount = 5;

export function levelRequirementLabel(minimum = 0) {
  return minimum ? `Requires ${minimum} completed ${minimum === 1 ? "level" : "levels"}` : "Open to all participants";
}

export type PostingAvailability = {
  remaining: number;
  minimumCompletedLevels?: number;
  completedLevels?: number;
};

export function canApplyToRole(role: PostingAvailability) {
  return role.remaining > 0 && (role.completedLevels ?? 0) >= (role.minimumCompletedLevels ?? 0);
}

export function hasAvailableRole(roles?: PostingAvailability[]) {
  return !roles || roles.some(canApplyToRole);
}
