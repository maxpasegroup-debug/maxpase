import type { PostingResource } from "@server/services/nicejobs/admin-posting";
import type { PostingLibraryChoice } from "@server/services/nicejobs/posting-resources";
import { isHttpsResource } from "@server/services/security/urls";
import { validJobBonusAmount } from "@client/lib/posting-terms";

export type PostingValues = {
  title: string; description: string; engagement: string; location: string; workArrangement: string;
  eligibility: string; compensation: string; companyName: string; durationAmount?: string;
};
export type RoleFields = {
  id: string; title: string; incentive: string; slots: string; placement: string; admissionIncentiveINR?: string; bonusAmount?: string; bonusCondition?: string;
  minimumCompletedLevels: string; resources: PostingResource[]; programmeIds?: string[];
};
export type PostingIssue = { field: string; label: string };

export function postingIssues(intent: "draft" | "publish", values: PostingValues, division: string, roles: RoleFields[],
  levelJobs: (string | null)[], library: PostingLibraryChoice[], code?: string) {
  const issues: PostingIssue[] = [];
  function need(field: string, label: string, present: boolean) {
    if (!present) issues.push({field, label});
  }
  need("divisionId", "Choose a business area", !!division);
  need("title", "Enter the posting title", !!values.title.trim());
  if (values.durationAmount) need("durationAmount", "Enter a positive whole number for the programme duration",
    Number.isSafeInteger(Number(values.durationAmount)) && Number(values.durationAmount) > 0);
  if (intent === "publish") {
    need("companyName", "Enter the company name", !!values.companyName.trim());
    need("description", "Describe the posting", !!values.description.trim());
    need("engagement", "Choose a job type", values.engagement !== "NOT_CONFIRMED");
    need("workArrangement", "Choose a work arrangement", values.workArrangement !== "PENDING");
    need("location", "Enter the location or remote region", !!values.location.trim());
    need("compensation", "Enter the pay terms", !!values.compensation.trim());
    need("eligibility", "Describe who qualifies", !!values.eligibility.trim());
  }
  for (const [index, role] of roles.entries()) {
    const prefix = roles.length > 1 ? "Role " + (index + 1) + " · " : "";
    const valid = (key: string, label: string, present: boolean) => need(role.id + "-" + key, prefix + label, present);
    const minimum = Number(role.minimumCompletedLevels);
    valid("prerequisite", "Enter a whole number of completed levels from 0 to 5000", Number.isSafeInteger(minimum) && minimum >= 0 && minimum <= 5000);
    if (role.admissionIncentiveINR) valid("admission-rate", "Enter a positive admission incentive with up to two decimal places", validJobBonusAmount(role.admissionIncentiveINR));
    if (role.bonusAmount || role.bonusCondition?.trim()) {
      valid("bonus", "Enter a positive bonus amount in rupees", validJobBonusAmount(role.bonusAmount?.trim() ?? ""));
      if (intent === "publish") valid("bonus-condition", "Describe when the bonus is earned", !!role.bonusCondition?.trim());
    }
    if (intent === "publish") {
      valid("title", "Enter a job title", !!role.title.trim());
      valid("incentive", "Enter an incentive", !!role.incentive.trim());
    }
    if (intent === "publish" || role.slots !== "") {
      const slots = Number(role.slots);
      valid("slots", "Enter a valid vacancy count", Number.isInteger(slots) && slots >= 1 && slots <= 2147483647);
    }
    if (role.placement !== "0") {
      const level = Number(role.placement);
      const occupant = levelJobs[level - 1];
      valid("level", "Choose an available Journey level", level > 0 && level <= levelJobs.length &&
        (!occupant || occupant.split("/")[0] === code) && !roles.some(other => other.id !== role.id && other.placement === role.placement));
    }
    for (const item of role.resources) {
      if (item.kind === "library") {
        need(item.id + "-remove", prefix + "Remove unavailable library resource · " + item.title, library.some(source => source.contentId === item.contentId && (!source.divisionId || source.divisionId === division)));
      } else {
        need(item.id + "-title", prefix + "Name the resource", !!item.title.trim());
        if (item.kind === "link") need(item.id + "-url", prefix + "Enter a valid HTTPS resource link", isHttpsResource(item.url));
        if (item.kind === "file") need(item.id + "-file", prefix + "Upload or remove the unfinished file", !!item.fileId);
      }
    }
  }
  return issues;
}
