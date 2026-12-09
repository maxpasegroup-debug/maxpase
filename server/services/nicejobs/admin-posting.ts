import { z } from "zod";
import { isPublicInHouseOpportunity } from "./in-house-opportunity";
import { opportunityConfiguration } from "./opportunity-configuration";
import { requiresProgramme } from "./programme-configuration";

export const postingTerms = z.object({
  location: z.string().trim().max(4000),
  workArrangement: z.enum(["PENDING", "REMOTE", "ONSITE", "HYBRID"]),
  compensation: z.string().trim().max(4000),
  incentives: z.string().trim().max(4000),
  eligibility: z.string().trim().max(4000),
}).strict();

export const adminPostingInput = z.object({
  intent: z.enum(["draft", "publish"]),
  postingKey: z.string().uuid(),
  id: z.string().min(1).max(200).optional(),
  revision: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000),
  engagement: z.enum(["NOT_CONFIRMED", "FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "PERFORMANCE_BASED", "PART_TIME_INCENTIVE"]),
  divisionId: z.string().min(1).max(200),
  terms: postingTerms,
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
  return opportunityConfiguration.parse({
    legalEmployer: { organizationId: company.id, legalName: company.legalName, label: company.legalName, status: "CONFIRMED", evidence: "Company profile " + company.id },
    divisionLabel: division, divisionStatus: "CONFIRMED",
    employmentType: data.engagement === "CONTRACT" ? "CONTRACTOR" : data.engagement === "INTERNSHIP" ? "INTERN" : "EMPLOYEE",
    eligibility: terms.eligibility, compensation: { status: "CONFIRMED", text: terms.compensation },
    incentives: terms.incentives ? { status: "CONFIRMED", text: terms.incentives } : { status: "NOT_APPLICABLE" },
    location: { status: "CONFIRMED", text: terms.location }, workArrangement: terms.workArrangement,
    reportingManager: { personId: manager.id, roleLabel: manager.displayName },
  });
}
