export const launchOpportunities = [
  { code: "JOB-001", name: "AIRA Startup Skool", role: "Academic Advisor", order: 20 },
  { code: "JOB-DCM", name: "Nidus Academy", role: "Defence Career Mentor", order: 30 },
] as const;
export type LaunchOpportunityCode = typeof launchOpportunities[number]["code"];
export const launchRoleCodes: string[] = launchOpportunities.map(opportunity => opportunity.code);

/** NICEJOBS only publishes work created by verified MAXPASE group companies. */
export function isPublicInHouseOpportunity(engagement: string) {
  return ["PART_TIME_INCENTIVE", "PART_TIME", "FULL_TIME", "CONTRACT", "INTERNSHIP", "PERFORMANCE_BASED"].includes(engagement);
}
