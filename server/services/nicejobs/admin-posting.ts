import { educationLevels } from "@client/lib/job-offer-matching";
import { durationUnits, validJobBonusAmount } from "@client/lib/posting-terms";
import { z } from "zod";
import { isHttpsResource } from "@server/services/security/urls";
import { isPublicInHouseOpportunity } from "./in-house-opportunity";
import { opportunityConfiguration } from "./opportunity-configuration";
import { requiresProgramme } from "./programme-configuration";

const resourceFields = { id: z.uuid(), title: z.string().trim().min(1).max(200),
  category: z.enum(["Resource", "Training material", "Marketing material"]) };
export const postingResource = z.discriminatedUnion("kind", [
  z.object({ ...resourceFields, kind: z.literal("link"), url: z.url().max(2000).refine(isHttpsResource) }).strict(),
  z.object({ ...resourceFields, kind: z.literal("file"), fileId: z.uuid() }).strict(),
  z.object({ ...resourceFields, kind: z.literal("library"), contentId: z.string().min(1).max(120) }).strict(),
]);
export type PostingResource = z.infer<typeof postingResource>;
export const postingRole = z.object({
  id: z.uuid(), title: z.string().trim().max(200), incentive: z.string().trim().max(4000),
  programmeIds: z.array(z.string().trim().min(1).max(120)).max(40).refine(ids => new Set(ids).size === ids.length).optional(),
  admissionIncentiveINR: z.string().refine(validJobBonusAmount, "Enter a positive admission incentive in rupees.").optional(),
  completionIncentiveINR: z.string().regex(/^(0|[1-9]\d*)(\.\d{1,2})?$/).optional(),
  bonus: z.object({ amountINR: z.string().refine(validJobBonusAmount, "Enter a positive bonus in INR with up to two decimal places."),
    condition: z.string().trim().max(1000) }).strict().optional(),
  // Draft intent only. Published placement is owned by the published journey order.
  journeyLevel: z.number().int().min(0).max(5000).optional(),
  slots: z.number().int().positive().max(2147483647).nullable(),
  minimumCompletedLevels: z.number().int().min(0).max(5000).optional(),
  resources: z.array(postingResource).max(30).refine(items => new Set(items.map(item => item.id)).size === items.length).optional(),
}).strict();
export type PostingRole = z.infer<typeof postingRole>;
export function roleIncentive(role: Pick<PostingRole, "incentive" | "admissionIncentiveINR">) {
  return role.admissionIncentiveINR ? [role.incentive, "₹" + role.admissionIncentiveINR + " per confirmed admission."].filter(Boolean).join(" ") : role.incentive;
}

export function publicPostingRole(role: PostingRole) {
  const { id, title, slots, minimumCompletedLevels, bonus } = role;
  const incentive = roleIncentive(role);
  return { id, title, incentive, slots, minimumCompletedLevels: minimumCompletedLevels ?? 0,
    ...(role.admissionIncentiveINR && { admissionIncentiveINR: role.admissionIncentiveINR }), ...(bonus && { bonus }) };
}

const profileCriteria = z.object({ education: z.enum(educationLevels).nullable(), minimumDailyMinutes: z.number().int().min(0).max(720) }).strict();

export const postingTerms = z.object({
  programmeDuration: z.object({ amount: z.number().int().positive(), unit: z.enum(durationUnits) }).strict().optional(),
  // Only legacy hiring postings use matching. Level jobs use criteria for programme access alone.
  matching: profileCriteria.optional(),
  programmeMatching: profileCriteria.optional(),
  companyName: z.string().trim().max(200).optional(),
  roles: z.array(postingRole).min(1).max(40).refine(rows => new Set(rows.map(row => row.id)).size === rows.length).optional(),
  location: z.string().trim().max(4000),
  workArrangement: z.enum(["PENDING", "REMOTE", "ONSITE", "HYBRID"]),
  compensation: z.string().trim().max(4000),
  incentives: z.string().trim().max(4000),
  eligibility: z.string().trim().max(4000),
}).strict();

export const adminPostingInput = z.object({
  intent: z.enum(["draft", "publish"]),
  expectedJourney: z.array(z.string().max(77).nullable()).max(5000).optional(),
  postingKey: z.string().uuid(),
  id: z.string().min(1).max(200).optional(),
  revision: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000),
  engagement: z.enum(["NOT_CONFIRMED", "FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "PERFORMANCE_BASED", "PART_TIME_INCENTIVE"]),
  divisionId: z.string().min(1).max(200),
  terms: postingTerms.required({ companyName: true, roles: true }),
}).strict();

type PostingVersion = {
  engagement: string; configuration: string | null; areas: { divisionId: string }[];
  template: { code: string; publishedVersionId: string | null };
};

export function canUsePostingEditor(v: PostingVersion) {
  if (v.areas.length !== 1 || requiresProgramme(v.template.code, null) ||
      !(v.engagement === "NOT_CONFIRMED" || isPublicInHouseOpportunity(v.engagement))) return false;
  if (v.configuration === null) return !v.template.publishedVersionId;
  try {
    const config = JSON.parse(v.configuration);
    return postingTerms.safeParse(config.posting).success &&
      Object.keys(config).every(key => ["schemaVersion", "posting", "opportunity"].includes(key)) &&
      !["programme", "partnerAgreement", "journey", "capacity", "referral", "brandId", "brandLabel"].some(key => config.opportunity?.[key]);
  } catch { return false; }
}

export function postingDisclosure(data: z.infer<typeof adminPostingInput>, company: { id: string; legalName: string },
  division: string, manager: { id: string; displayName: string }) {
  const terms = data.terms;
  const incentives = terms.roles.length === 1 ? roleIncentive(terms.roles[0]) : "See the incentive listed for each job.";
  return opportunityConfiguration.parse({
    legalEmployer: { organizationId: company.id, legalName: company.legalName, label: terms.companyName || company.legalName, status: "CONFIRMED", evidence: "Company profile " + company.id },
    divisionLabel: division, divisionStatus: "CONFIRMED",
    employmentType: data.engagement === "CONTRACT" ? "CONTRACTOR" : data.engagement === "INTERNSHIP" ? "INTERN" : "EMPLOYEE",
    eligibility: terms.eligibility, compensation: { status: "CONFIRMED", text: terms.compensation },
    incentives: incentives ? { status: "CONFIRMED", text: incentives } : { status: "NOT_APPLICABLE" },
    location: { status: "CONFIRMED", text: terms.location }, workArrangement: terms.workArrangement,
    reportingManager: { personId: manager.id, roleLabel: manager.displayName },
  });
}
