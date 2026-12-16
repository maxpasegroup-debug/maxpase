import { formatJobBonus, formatProgrammeDuration, type ProgrammeDuration } from "@client/lib/posting-terms";
import { levelRequirementLabel } from "@client/lib/job-level-requirement";
import type { candidateDisclosure } from "@server/services/nicejobs/applications";
import type { PostingRole } from "@server/services/nicejobs/admin-posting";

export function PostingJobs({ companyName, roles, programmeDuration }: { companyName?: string; programmeDuration?: ProgrammeDuration; roles: (PostingRole & { remaining?: number })[] }) {
  return <section><h3>{companyName ? "Jobs at " + companyName : "Jobs"}</h3>
    {programmeDuration && <p>Programme duration · {formatProgrammeDuration(programmeDuration)}</p>}
    <dl className="nj-detail">{roles.map(role => <div key={role.id}><dt>{role.title || "Untitled job"}</dt>
      <dd>{levelRequirementLabel(role.minimumCompletedLevels)}</dd><dd>Incentive · {role.incentive || "Not set"}</dd>{role.bonus && <dd>One-time bonus · {formatJobBonus(role.bonus)}</dd>}<dd>Vacancy slots · {role.slots ?? "Not set"}
        {role.remaining !== undefined && (role.remaining === 0 ? " · Full" : ` · ${role.remaining} open`)}</dd></div>)}</dl>
  </section>;
}

export function OpportunityDisclosure({ disclosure, roles }: { disclosure: ReturnType<typeof candidateDisclosure>; roles?: (PostingRole & {remaining: number})[] }) {
  if (!disclosure) return <p>Opportunity terms are awaiting confirmation.</p>;
  const partner = disclosure.employmentType === "INDEPENDENT_PARTNER";
  return <>{disclosure.posting && <PostingJobs companyName={disclosure.posting.companyName} programmeDuration={disclosure.posting.programmeDuration} roles={roles ?? disclosure.posting.roles}/>}<dl className="nj-detail nj-opportunity-disclosure"><dt>{partner ? "Legal counterparty" : "Legal employer"}</dt><dd>{disclosure.legalEmployer ?? "Awaiting verification"}</dd>{disclosure.brand && <><dt>Brand</dt><dd>{disclosure.brand}</dd></>}<dt>Division</dt><dd>{disclosure.division}</dd><dt>Engagement</dt><dd>{partner ? "Independent partner / referral arrangement; this is not employment" : disclosure.employmentType.replaceAll("_", " ")}</dd>{partner && <><dt>Partner agreement</dt><dd>{disclosure.partnerAgreement?.text ?? "Pending verification"}</dd><dt>Agreement version</dt><dd>{disclosure.partnerAgreement?.version ?? "Pending verification"}</dd></>}{disclosure.programme && <><dt>Programme fee before tax</dt><dd>{disclosure.programme.currency} {(disclosure.programme.feeMinor / 100).toFixed(2)}</dd><dt>Tax basis</dt><dd>{disclosure.programme.taxBasisPoints / 100}%</dd><dt>Payment conditions</dt><dd>{disclosure.programme.paymentConditions}</dd><dt>Refund and cancellation</dt><dd>{disclosure.programme.refundRules}</dd></>}{disclosure.qualifyingPayment && <><dt>Qualifying admission</dt><dd>Official enrollment and verified net payment of at least {disclosure.qualifyingPayment.currency} {(Number(disclosure.qualifyingPayment.minor) / 100).toLocaleString("en-IN")}. Refunds and cancellations are checked before incentive approval.</dd></>}<dt>Eligibility</dt><dd>{disclosure.eligibility}</dd><dt>Compensation</dt><dd>{disclosure.compensation}</dd><dt>Incentives</dt><dd>{disclosure.incentives}</dd><dt>Location</dt><dd>{disclosure.location}</dd><dt>Work arrangement</dt><dd>{disclosure.workArrangement.replaceAll("_", " ")}</dd>{disclosure.reportingManager && <><dt>{partner ? "Responsible contact" : "Reports to"}</dt><dd>{disclosure.reportingManager}</dd></>}</dl></>;
}
