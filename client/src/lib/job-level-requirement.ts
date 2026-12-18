export function levelRequirementLabel(minimum = 0) {
  return minimum ? `Requires ${minimum} completed ${minimum === 1 ? "level" : "levels"}` : "Open to all participants";
}

export type PostingAvailability = {
  remaining: number;
  reservedForParticipant?: boolean;
  minimumCompletedLevels?: number;
  completedLevels?: number;
};

function meetsLevelRequirement(role: PostingAvailability) {
  return (role.completedLevels ?? 0) >= (role.minimumCompletedLevels ?? 0);
}

export function canStudyRole(role: PostingAvailability) {
  return (role.remaining > 0 || role.reservedForParticipant === true) && meetsLevelRequirement(role);
}

export function canApplyToRole(role: PostingAvailability) {
  return role.remaining > 0 && meetsLevelRequirement(role);
}

export function hasAvailableRole(roles?: PostingAvailability[]) {
  return !roles || roles.some(canApplyToRole);
}
