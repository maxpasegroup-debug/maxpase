import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { dayBounds, localDay } from "./employee";
import { qualifyingAdmissions } from "./qualifying-admissions";
import { NiceJobsError } from "./input";
import { cumulativeAdmissionRule, cumulativeEntitlement, type CumulativeAdmissionRule } from "./monthly-incentive-rule";

function groupKey(rule: CumulativeAdmissionRule) {
  return JSON.stringify([rule.timezone,[...rule.sharedJobVersionIds].sort(),rule.totalsMinor]);
}

export async function monthlyRecognition(db: Prisma.TransactionClient, input: {
  rule: CumulativeAdmissionRule; versionId: string; jobVersionId: string; currency: string; companyId: string; productId: string;
  stage: "calculate" | "post" | "reconcile"; personId: string; admissionId: string; verifiedAt: Date; requireScope(divisionId:string): Promise<void>;
}) {
  const {rule,verifiedAt} = input;
  const month = localDay(verifiedAt,rule.timezone).slice(0,7);
  const next = new Date(month+"-01T12:00:00.000Z"); next.setUTCMonth(next.getUTCMonth()+1);
  const period = { gte: dayBounds(month+"-01",rule.timezone).start, lt: dayBounds(next.toISOString().slice(0,10),rule.timezone).start };
  const jobs = rule.sharedJobVersionIds.length ? rule.sharedJobVersionIds : [input.jobVersionId];
  if (!jobs.includes(input.jobVersionId)) throw new NiceJobsError("This opportunity is outside the published monthly pool");
  const versions = await db.niceJobsIncentiveVersion.findMany({
    where: { policy: {companyId:input.companyId,jobVersionId:{in:jobs},jobVersion:{template:{productId:input.productId}}},
      currency:input.currency, publishedAt:{lte:verifiedAt}, effectiveAt:{lte:verifiedAt},status:{in:["PUBLISHED","ARCHIVED"]}},
    orderBy:[{effectiveAt:"desc"},{number:"desc"}],select:{id:true,policyId:true,definition:true,expiresAt:true,
      policy:{select:{jobVersionId:true,divisionId:true}}}
  });
  const seen = new Set<string>();
  const peers = versions.filter(v => {
    if(seen.has(v.policyId)) return false;
    seen.add(v.policyId);
    if (v.expiresAt && v.expiresAt <= verifiedAt) return false;
    if (!rule.sharedJobVersionIds.length) return v.id === input.versionId;
    const peer = cumulativeAdmissionRule.safeParse(JSON.parse(v.definition).rule);
    return peer.success && groupKey(peer.data) === groupKey(rule);
  });
  if (!peers.some(v => v.id===input.versionId) || peers.length!==jobs.length || new Set(peers.map(v=>v.policy.jobVersionId)).size!==jobs.length)
    throw new NiceJobsError("Each shared opportunity needs one matching, effective, independently published monthly policy");
  for(const divisionId of new Set(peers.map(v=>v.policy.divisionId))) await input.requireScope(divisionId);
  const policyIds = peers.map(v=>v.policyId).sort();
  // All jobs sharing this table lock the same root, serializing concurrent calculations across assignments.
  await db.niceJobsIncentivePolicy.update({where:{id:policyIds[0]},data:{writeSequence:{increment:1}},select:{id:true}});
  const versionsInScope = peers.map(v=>v.id);
  const prior = await db.niceJobsIncentiveEarning.findMany({
    where:{assignment:{profile:{companyId:input.companyId,personId:input.personId},versionId:{in:jobs}},
      policyId:{in:policyIds},currency:input.currency,admissionId:{not:null},admission:{verifiedAt:period},
      status:input.stage === "calculate" ? {in:["CALCULATED","UNDER_REVIEW","APPROVED","POSTED"]} : "POSTED"},
    select:{id:true,status:true,admissionId:true,amountMinor:true,policyVersionId:true,policyVersion:{select:{definition:true}},ledger:{select:{reversal:{select:{amountMinor:true}}}}}
  });
  // A later publication may add rows while preserving every previously approved rate.
  // Repricing past rows or changing the pool/calendar requires independent financial review.
  for (const earning of prior) {
    if (versionsInScope.includes(earning.policyVersionId)) continue;
    const earlier = cumulativeAdmissionRule.safeParse(JSON.parse(earning.policyVersion.definition).rule);
    const compatible = earlier.success && earlier.data.timezone === rule.timezone &&
      JSON.stringify([...earlier.data.sharedJobVersionIds].sort()) === JSON.stringify([...rule.sharedJobVersionIds].sort()) &&
      earlier.data.totalsMinor.length <= rule.totalsMinor.length &&
      earlier.data.totalsMinor.every((amount,index) => amount === rule.totalsMinor[index]);
    if (!compatible) throw new NiceJobsError("A published rate, pool or accounting calendar changed mid-cycle. Review the existing balance before recalculating.");
    versionsInScope.push(earning.policyVersionId);
  }
  const previous = input.stage === "reconcile" ? prior : prior.filter(r=>r.admissionId!==input.admissionId);
  const ids = [...new Set([...previous.map(r=>r.admissionId!),input.admissionId])];
  // Count qualified source rows, never applications, leads or raw performance counts.
  const valid = new Set<string>();
  const count = await qualifyingAdmissions(db,{id:{in:ids},companyId:input.companyId,verifiedAt:period,
    referral:{assignment:{profile:{companyId:input.companyId,personId:input.personId},versionId:{in:jobs}}}},input.currency, id=>valid.add(id));
  const groupId = createHash("sha256").update(JSON.stringify([input.companyId,input.personId,month,input.currency,policyIds])).digest("hex");
  const label = "Monthly cumulative correction ["+groupId+"] ";
  const adjustments = await db.niceJobsWalletAdjustment.findMany({where:{policyVersionId:{in:versionsInScope},description:{in:prior.map(earning=>label+earning.id)},
    wallet:{currency:input.currency,assignment:{profile:{personId:input.personId,companyId:input.companyId},versionId:{in:jobs}}}},
    select:{id:true,status:true,revision:true,amountMinor:true,direction:true,ledger:{select:{amountMinor:true,reversal:{select:{amountMinor:true}}}}}});
  const postedCorrections = adjustments.reduce((sum,row)=>sum+(row.ledger?.amountMinor??0n)+(row.ledger?.reversal?.amountMinor??0n),0n);
  const recognized = previous.filter(r=>r.status==="POSTED" || valid.has(r.admissionId!)).reduce((sum,r)=>sum+(r.amountMinor??0n)+(r.ledger?.reversal?.amountMinor??0n),postedCorrections);
  return {...cumulativeEntitlement(rule,count,recognized),priorMinor:recognized,label,openCorrection:adjustments.find(r=>["DRAFT","UNDER_REVIEW","APPROVED"].includes(r.status)),month,timezone:rule.timezone,policyVersionIds:versionsInScope,period};
}
