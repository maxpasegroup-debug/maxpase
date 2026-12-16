import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { NiceJobsAssignment, NiceJobsReferralLink, NiceJobsVersion, NiceJobsWallet, PrismaClient } from "@prisma/client";
import { createFinanceService } from "@server/services/nicejobs/finance";
import { createWorkforceCommandCenter } from "@server/services/nicejobs/command-center";
import type { FinanceAttentionKind } from "@server/services/nicejobs/finance-attention";
import type { LaunchOpportunityCode } from "@server/services/nicejobs/in-house-opportunity";
import { currentEarningsMonth, readMonthlyEarnings, readParticipantIncentives } from "@server/services/nicejobs/overview-progress";
import { incentivePolicy } from "@server/services/nicejobs/finance-input";
import { buildAuditEventData } from "@server/services/audit/audit-service";

export async function checkParticipantFinance(db: PrismaClient, companyId:string, divisionId:string, productId:string, directorId: string) {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost" || !/^\/nicejobs_test_[0-9a-f]{32}$/.test(url.pathname))
    throw new Error("The finance integration fixture requires the harness’s isolated database");

  const now = new Date(), verifiedAt = new Date(now.getTime()-60_000), publishedAt = new Date(now.getTime()-3600_000);
  const finance = createFinanceService(db,()=>now);
  const dashboard = createWorkforceCommandCenter(db);
  async function checkQueue(kind: FinanceAttentionKind, opportunity: LaunchOpportunityCode, ids: string[]) {
    const [overview, page] = await Promise.all([
      dashboard.executiveOverview(directorId, { divisionId }, { opportunity }),
      finance.records(directorId, kind, { management: true, divisionId, opportunity,
        financeAttention: kind === "exceptions" ? "failed" : "pending" }),
    ]);
    assert.equal(overview.outcomes.financeAttention?.[kind], ids.length, opportunity + " dashboard " + kind);
    assert.deepEqual(page.records.map(row => row.id), ids, opportunity + " queue " + kind);
  }
  type WalletBalance = [walletId: string, currency: string, minor: string];
  async function checkLiabilities(opportunity: LaunchOpportunityCode | undefined, expected: WalletBalance[]) {
    const [overview, page] = await Promise.all([
      dashboard.executiveOverview(directorId, { divisionId }, { opportunity }),
      finance.list(directorId, { management: true, divisionId, incentiveLiabilities: "1", opportunity }),
    ]);
    const totals = new Map<string, bigint>();
    for (const [, currency, minor] of expected) totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(minor));
    const currencies = [...totals].sort(([a], [b]) => a.localeCompare(b));
    assert.deepEqual(overview.outcomes.incentiveLiabilities,
      currencies.map(([currency, minor]) => ({ currency, amountMinor: minor.toString() })));
    assert.deepEqual(overview.outcomes.analytics.liability?.map(series => [series.currency, series.buckets.at(-1)?.amountMinor]),
      currencies.map(([currency, minor]) => [currency, minor.toString()]), "The final historical balance reconciles with the live wallet total");
    assert.deepEqual(page.records.map(row => [row.id, row.currency, row.outstandingMinor]),
      [...expected].sort(([a], [b]) => a.localeCompare(b)));
  }
  async function staff(name:string) {
    const person = await db.person.create({data:{displayName:name}});
    const user = await db.user.create({data:{personId:person.id,email:name+"@example.invalid",timezone:"Asia/Kolkata"}});
    return {personId:person.id,userId:user.id};
  }
  const [creator,reviewer,earner] = await Promise.all([staff("fixture-finance"),staff("fixture-reviewer"),staff("fixture-earner")]);
  const permissions = await db.permission.findMany({where:{OR:[{key:{startsWith:"nicejobs.finance."}},{key:{in:[
    "organization.read","nicejobs.workspace.read","nicejobs.workspace.self","person.read","request.read","request.manage","approval.read","approval.decide","control.read","control.evaluate","notification.read","activity.read","event.read"
  ]}}]},select:{id:true}});
  const role = await db.role.create({data:{name:"Fixture finance officer",key:"qa-finance",organizationId:divisionId,
    permissions:{create:permissions.map(p=>({permissionId:p.id}))}}});
  const workerRead = await db.permission.findFirstOrThrow({where:{key:"nicejobs.finance.self.read"}});
  const participantRole = await db.role.create({data:{key:"qa-finance-self",name:"Fixture own wallet",organizationId:divisionId,
    permissions:{create:[{permissionId:workerRead.id}]}}});
  for (const person of [creator,reviewer,earner]) await db.membership.create({data:{personId:person.personId,organizationId:divisionId,
    roles:{create:{roleId:person===earner ? participantRole.id : role.id}}}});
  const source=await db.niceJobsSourceConnection.create({data:{companyId,name:"Test payment import",credentialReference:"local-fixture",creatorUserId:creator.userId,status:"ACTIVE"}});
  async function control(name:string,permission:string) {
    return db.controlPoint.create({data:{name,organizationId:divisionId,kind:"HUMAN_DECISION",requiredPermission:permission,
      rules:{create:{stageIndex:1,requiredPermission:permission,approverUserId:reviewer.userId}}}});
  }
  const creditPoint=await control("Fixture credit review","nicejobs.finance.incentive.approve");
  const adjustPoint=await control("Fixture adjustment review","nicejobs.finance.adjustment.approve");
  const settlementPoint=await control("Fixture settlement review","nicejobs.finance.settlement.approve");
  async function activateVersion(versionId: string, participant = earner, postingRoleId?: string) {
    const identity = { companyId, personId: participant.personId };
    const profile = await db.niceJobsWorkerProfile.upsert({ where: { companyId_personId: identity }, create: identity, update: {} });
    const application=await db.niceJobsApplication.create({data:{versionId,companyId,divisionId,postingRoleId,candidateId:participant.personId,creatorUserId:participant.userId,status:"OFFER_ACCEPTED"}});
    const offer=await db.niceJobsOffer.create({data:{applicationId:application.id,number:1,status:"ACCEPTED",acceptedAt:publishedAt,snapshot:"{}",createdByUserId:creator.userId}});
    const plan=await db.niceJobsTrainingPlan.create({data:{versionId,configuration:JSON.stringify({orientation:null,ojt:null,readiness:null}),fingerprint:"fixture-"+versionId}});
    const onboarding=await db.niceJobsOnboarding.create({data:{applicationId:application.id,offerId:offer.id,planId:plan.id,status:"READY",readinessStatus:"READY",completedAt:publishedAt}});
    const action="nicejobs.onboarding.decide_readiness";
    const audit=await db.auditEvent.create({data:buildAuditEventData({actorUserId:reviewer.userId,actorPersonId:reviewer.personId,organizationId:divisionId,
      action,entityType:"NiceJobsOnboarding",entityId:onboarding.id,result:"SUCCESS"})});
    const event=await db.operationalEvent.create({data:{eventType:action,organizationId:divisionId,entityType:"NiceJobsOnboarding",
      entityId:onboarding.id,reference:"test-ready-"+versionId,auditId:audit.id}});
    const readiness=await db.niceJobsTrainingReview.create({data:{onboardingId:onboarding.id,kind:"READINESS",outcome:"READY",privateNotes:"Reviewed",
      reviewerUserId:reviewer.userId,reviewerPersonId:reviewer.personId,eventId:event.id,reviewedAt:publishedAt}});
    return db.niceJobsAssignment.create({data:{profileId:profile.id,versionId,divisionId,status:"ACTIVE",lifecycle:"ACTIVE",
      activatedAt:publishedAt,startDate:publishedAt,readinessReviewId:readiness.id,onboardingId:onboarding.id}});
  }
  const jobs: { job: NiceJobsVersion; assignment: NiceJobsAssignment; referral: NiceJobsReferralLink; wallet: NiceJobsWallet }[] = [];
  const advisorRole = { id: randomUUID(), title: "Advisor", incentive: "Per admission", slots: 2,
    bonus: { amountINR: "12.50", condition: "Complete the induction" } };
  for(const code of ["JOB-001","JOB-DCM"]){
    const template = await db.niceJobsTemplate.upsert({
      where: { companyId_code: { companyId, code } }, create: { companyId, productId, code }, update: {},
      include: { versions: { select: { number: true }, orderBy: { number: "desc" }, take: 1 } },
    });
    const number = (template.versions[0]?.number ?? 0) + 1;
    const posting = code === "JOB-001" ? { companyName: "Fixture", location: "Remote", workArrangement: "REMOTE",
      eligibility: "", compensation: "Verified performance", incentives: "", roles: [
        { ...advisorRole, id: randomUUID(), title: "Supervisor", bonus: { amountINR: "105", condition: "Lead the induction" } }, advisorRole,
      ] } : undefined;
    const configuration=JSON.stringify({schemaVersion: 1, posting, opportunity:{
      legalEmployer:{organizationId:companyId,label:"Fixture",legalName:"Fixture",status:"CONFIRMED",evidence:"integration"},
      divisionLabel:"Fixture",divisionStatus:"CONFIRMED",employmentType:"INDEPENDENT_PARTNER",eligibility:"Approved test eligibility",
      compensation:{status:"CONFIRMED",text:"Verified performance"},incentives:{status:"CONFIRMED",text:"Published fixture table"},
      location:{status:"CONFIRMED",text:"Remote"},workArrangement:"REMOTE",reportingManager:{personId:creator.personId,roleLabel:"Reviewer"},
      capacity:{admissionLimit:50,participantLimit:10,currency:"INR",qualifyingPaymentMinor:"100",evidence:"test threshold"}
    }});
    const job=await db.niceJobsVersion.create({data:{templateId:template.id,number,title:code,configuration,status:"PUBLISHED",publishedAt,engagement:"INDEPENDENT_PARTNER",
      areas:{create:{divisionId}}}});
    const assignment=await activateVersion(job.id, earner, posting ? advisorRole.id : undefined);
    const referral=await db.niceJobsReferralLink.create({data:{companyId,versionId:job.id,assignmentId:assignment.id,token:randomUUID(),destination:"https://example.invalid/fixture"}});
    const wallet=await db.niceJobsWallet.create({data:{assignmentId:assignment.id,currency:"INR",creatorUserId:creator.userId}});
    jobs.push({job,assignment,referral,wallet});
  }
  const rule={type:"MONTHLY_CUMULATIVE",timezone:"Asia/Kolkata",sharedJobVersionIds:jobs.map(r=>r.job.id),
    totalsMinor:["800000","1600000","2400000","3600000","5000000"]};
  const versions=[];
  for(const record of jobs) {
    const policy=await db.niceJobsIncentivePolicy.create({data:{companyId,divisionId,name:"Fixture shared table",jobVersionId:record.job.id}});
    const definition=incentivePolicy.parse({name:"Fixture shared table",divisionId,jobVersionId:record.job.id,frameworkVersionId:"fixture-metric",metricKey:"ADMISSIONS",
      currency:"INR",effectiveAt:publishedAt.toISOString(),eligibility:{requireActive:true,minimumActual:"1",allowedStatuses:["ON_TRACK"],excludedPipStatuses:[]},
      rule,rounding:"FLOOR",approvalControlPointId:creditPoint.id,adjustmentControlPointId:adjustPoint.id,settlementControlPointId:settlementPoint.id,
      settlement:{allowAdjustments:true,minimumMinor:"1"}});
    versions.push(await db.niceJobsIncentiveVersion.create({data:{policyId:policy.id,number:1,status:"PUBLISHED",effectiveAt:publishedAt,publishedAt,
      ownerUserId:creator.userId,reviewerUserId:reviewer.userId,currency:"INR",definition:JSON.stringify(definition)}}));
  }
  const command=(operation:string,args:Record<string,unknown>)=>({operation,confirmed:true,idempotencyKey:randomUUID(),reason:"Integration review",...args});
  async function approve(requestId:string) {
    const approval=await db.siaApproval.findFirstOrThrow({where:{requestId,approverUserId:reviewer.userId}});
    await assert.rejects(finance.mutate(earner.userId,command("DECIDE",{requestId,approvalId:approval.id,decision:"APPROVED"})));
    await finance.mutate(reviewer.userId,command("DECIDE",{requestId,approvalId:approval.id,decision:"APPROVED"}));
  }
  let lastEarning="",lastAdmission="";
  for(let index=0;index<4;index++) {
    const jobIndex=index<3?0:1, job=jobs[jobIndex];
    const admission=await db.niceJobsAdmission.create({data:{referralId:job.referral.id,companyId,recordedByUserId:creator.userId,status:"VERIFIED",
      verifiedByUserId:reviewer.userId,verifiedAt,externalAdmissionId:"test-admission-"+index,eventReference:randomUUID(),evidenceReference:"application evidence",
      verificationEvidenceReference:"source register"}});
    await db.niceJobsSourceEvent.create({data:{companyId,connectionId:source.id,admissionId:admission.id,referralId:job.referral.id,
      externalEventId:randomUUID(),externalTransactionId:randomUUID(),eventType:"PAYMENT_RECEIVED",fingerprint:"qa",payload:"{}",status:"VERIFIED",currency:"INR",amountMinor:100n,occurredAt:verifiedAt}});
    const calculation=command("CALCULATE_ADMISSION",{policyVersionId:versions[jobIndex].id,admissionId:admission.id});
    await assert.rejects(finance.mutate(earner.userId,calculation));
    const {id}=await finance.mutate(creator.userId,calculation);
    assert.ok(id);
    assert.equal((await finance.mutate(creator.userId,calculation)).id,id);
    const row=await db.niceJobsIncentiveEarning.findUniqueOrThrow({where:{id}});
    assert.equal(row.amountMinor,index===3 ? 1200000n : 800000n);
    if (index === 0) await checkQueue("incentives", "JOB-001", []);
    await assert.rejects(finance.mutate(creator.userId,command("EARNING_POST",{earningId:id,revision:row.revision})));
    await finance.mutate(creator.userId,command("EARNING_SUBMIT",{earningId:id,revision:row.revision}));
    const submitted=await db.niceJobsIncentiveEarning.findUniqueOrThrow({where:{id}});
    if (index === 0) {
      await checkQueue("incentives", "JOB-001", [id]);
      const ordinary = await finance.list(directorId, { management: true, divisionId, assignmentId: job.assignment.id });
      assert.deepEqual(ordinary.records.map(row => [row.id, row.pendingMinor, row.postedMinor]), [[job.wallet.id, "800000", "0"]]);
    }
    await approve(submitted.requestId!);
    const accepted=await db.niceJobsIncentiveEarning.findUniqueOrThrow({where:{id}});
    if (index === 0) await checkQueue("incentives", "JOB-001", [id]);
    if (index === 0) await checkLiabilities(undefined, []);
    const post=command("EARNING_POST",{earningId:id,revision:accepted.revision});
    await finance.mutate(creator.userId,post);
    await finance.mutate(creator.userId,post);
    lastEarning=id; lastAdmission=admission.id;
  }
  const wallets=jobs.map(row=>row.wallet.id);
  const advisorBalance = (minor: string): WalletBalance => [wallets[0], "INR", minor];
  const mentorBalance = (minor: string): WalletBalance => [wallets[1], "INR", minor];
  await checkLiabilities(undefined, [advisorBalance("2400000"), mentorBalance("1200000")]);
  const total=async()=>(await db.niceJobsWalletLedger.aggregate({where:{walletId:{in:wallets}},_sum:{amountMinor:true}}))._sum.amountMinor;
  assert.equal(await total(),3600000n);
  await db.niceJobsSourceEvent.create({data:{companyId,connectionId:source.id,admissionId:lastAdmission,referralId:jobs[1].referral.id,
    externalEventId:randomUUID(),externalTransactionId:randomUUID(),eventType:"PAYMENT_REFUNDED",fingerprint:"qa-refund",payload:"{}",status:"VERIFIED",currency:"INR",amountMinor:100n,occurredAt:now}});
  const recalc=command("MONTHLY_RECONCILE",{earningId:lastEarning});
  const {id:adjustmentId}=await finance.mutate(creator.userId,recalc);
  assert.ok(adjustmentId);
  const adjustment=await db.niceJobsWalletAdjustment.findUniqueOrThrow({where:{id:adjustmentId}});
  assert.equal(adjustment.amountMinor,1200000n); assert.equal(adjustment.direction,"DEBIT");
  await checkQueue("adjustments", "JOB-DCM", []);
  await finance.mutate(creator.userId,command("ADJUSTMENT_SUBMIT",{adjustmentId,revision:adjustment.revision}));
  const pending=await db.niceJobsWalletAdjustment.findUniqueOrThrow({where:{id:adjustmentId}});
  await checkQueue("adjustments", "JOB-DCM", [adjustmentId]);
  await checkQueue("adjustments", "JOB-001", []);
  await approve(pending.requestId!);
  const approved=await db.niceJobsWalletAdjustment.findUniqueOrThrow({where:{id:adjustmentId}});
  await checkQueue("adjustments", "JOB-DCM", [adjustmentId]);
  await checkLiabilities("JOB-DCM", [mentorBalance("1200000")]);
  await finance.mutate(creator.userId,command("ADJUSTMENT_POST",{adjustmentId,revision:approved.revision}));
  await checkLiabilities("JOB-DCM", [mentorBalance("0")]);
  await finance.mutate(creator.userId,command("MONTHLY_RECONCILE",{earningId:lastEarning}));
  assert.equal(await total(),2400000n);
  assert.equal(await db.niceJobsWalletLedger.count({where:{walletId:{in:wallets}}}),5);
  assert.equal(await db.niceJobsWalletAdjustment.count({where:{walletId:{in:wallets}}}),1);
  await db.niceJobsAdmission.create({data:{referralId:jobs[0].referral.id, companyId, recordedByUserId:creator.userId,
    externalAdmissionId:"awaiting-independent-review", eventReference:randomUUID(), evidenceReference:"fixture admission register"}});
  const month = currentEarningsMonth("Asia/Kolkata");
  assert.deepEqual(await readMonthlyEarnings(earner.userId, month), { earnedMinor: 2400000n, admissions: 3 });
  const terms = await readParticipantIncentives(earner.userId, month);
  assert.deepEqual(terms.map(row => row.jobVersionId).sort(), jobs.map(row => row.job.id).sort());
  const ledger = await finance.wallet(earner.userId, wallets[1], { month, ledgerType: "ADJUSTMENT" });
  assert.deepEqual(ledger.ledger.map(row => row.amountMinor), ["-1200000"]);
  await assert.rejects(finance.wallet(creator.userId, wallets[1], { month }), /unavailable for this participant/);
  const settlement = createFinanceService(db);
  const act = (operation: string, args: Record<string, unknown>) => settlement.mutate(creator.userId, command(operation, args));
  const { id: periodId } = await act("SETTLEMENT_CREATE", { policyVersionId: versions[0].id, from: publishedAt.toISOString(), until: new Date().toISOString() });
  const { id: statementId } = await act("STATEMENT_GENERATE", { periodId, revision: 0, walletId: wallets[0] });
  assert.ok(periodId && statementId);
  await checkQueue("settlements", "JOB-001", []);
  await act("SETTLEMENT_SUBMIT", { periodId, revision: 1 });
  const loadPeriod = () => db.niceJobsSettlementPeriod.findUniqueOrThrow({ where: { id: periodId! } });
  await checkQueue("settlements", "JOB-001", [periodId]);
  await approve((await loadPeriod()).requestId!);
  await checkQueue("settlements", "JOB-001", [periodId]);
  await checkQueue("settlements", "JOB-DCM", []);
  await act("SETTLEMENT_POST", { periodId, revision: (await loadPeriod()).revision });
  await checkLiabilities("JOB-001", [advisorBalance("2400000")]);
  const payout = command("PAYOUT_REQUEST", { statementId });
  const intent = await settlement.mutate(creator.userId, payout);
  assert.equal((await settlement.mutate(creator.userId, payout)).id, intent.id);
  await act("SETTLEMENT_CLOSE", { periodId, revision: (await loadPeriod()).revision });
  assert.equal(await db.niceJobsPaymentReceipt.count({ where: { intentId: intent.id! } }), 0);
  const advisorReferralId = jobs[0].referral.id;
  const advisorAssignmentId = jobs[0].assignment.id;
  const [advisorPolicy, mentorPolicy] = versions;
  async function postApprovedAdjustment(adjustmentId: string) {
    const load = () => db.niceJobsWalletAdjustment.findUniqueOrThrow({ where: { id: adjustmentId } });
    await act("ADJUSTMENT_SUBMIT", { adjustmentId, revision: (await load()).revision });
    await approve((await load()).requestId!);
    await act("ADJUSTMENT_POST", { adjustmentId, revision: (await load()).revision });
  }
  async function checkReceiptAndReconciliation() {
    const definition = incentivePolicy.parse(JSON.parse(advisorPolicy.definition));
    const usdPolicy = await db.niceJobsIncentivePolicy.create({ data: {
      companyId, divisionId, jobVersionId: definition.jobVersionId, name: "Fixture USD adjustments",
      versions: { create: { number: 1, status: "PUBLISHED", currency: "USD", effectiveAt: publishedAt, publishedAt,
        ownerUserId: creator.userId, reviewerUserId: reviewer.userId,
        definition: JSON.stringify({ ...definition, currency: "USD", rule: { type: "FIXED_AMOUNT", amountMinor: "250" } }) } },
    }, include: { versions: true } });
    const usdVersion = usdPolicy.versions[0].id;
    const usdWallet = await db.niceJobsWallet.create({ data: {
      assignmentId: advisorAssignmentId, currency: "USD", creatorUserId: creator.userId,
    } });
    const bonus = await act("ADJUSTMENT_CREATE", { walletId: usdWallet.id, policyVersionId: usdVersion,
      direction: "CREDIT", amountMinor: "250", description: "Fixture foreign currency incentive" });
    assert.ok(bonus.id);
    await postApprovedAdjustment(bonus.id);
    const award = { walletId: wallets[0], policyVersionId: advisorPolicy.id, reason: "Induction completion verified" };
    const adminWallet = () => settlement.wallet(creator.userId, wallets[0], { management: true });
    const listing = (await adminWallet()).jobBonus;
    assert.equal(listing?.title, advisorRole.title);
    assert.equal(listing?.amountINR, advisorRole.bonus.amountINR);
    assert.deepEqual(listing?.policies.map(policy => policy.id), [advisorPolicy.id]);
    assert.equal((await settlement.wallet(earner.userId, wallets[0])).jobBonus, null);
    await assert.rejects(settlement.mutate(earner.userId, command("JOB_BONUS_CREATE", award)));
    await assert.rejects(act("JOB_BONUS_CREATE", { ...award, amountMinor: "9000" }));
    await assert.rejects(act("JOB_BONUS_CREATE", { ...award, walletId: usdWallet.id, policyVersionId: usdVersion }), /INR/);
    await assert.rejects(act("JOB_BONUS_CREATE", { ...award, policyVersionId: mentorPolicy.id }), /same-job/);
    await assert.rejects(act("JOB_BONUS_CREATE", { ...award, walletId: wallets[1], policyVersionId: mentorPolicy.id }), /listed job bonus/);

    const firstRequest = await act("JOB_BONUS_CREATE", award);
    const firstAward = await db.niceJobsWalletAdjustment.findUniqueOrThrow({ where: { id: firstRequest.id } });
    const review = await db.siaApproval.findFirstOrThrow({ where: { requestId: firstAward.requestId!, approverUserId: reviewer.userId } });
    const decision = { requestId: firstAward.requestId!, approvalId: review.id, decision: "REJECTED" };
    await assert.rejects(act("DECIDE", decision));
    await settlement.mutate(reviewer.userId, command("DECIDE", decision));
    assert.equal(await db.niceJobsWalletLedger.count({ where: { adjustmentId: firstAward.id } }), 0);
    assert.equal((await adminWallet()).jobBonus?.policies[0]?.id, advisorPolicy.id);

    const requests = [command("JOB_BONUS_CREATE", award), command("JOB_BONUS_CREATE", award)];
    const results = await Promise.allSettled(requests.map(request => settlement.mutate(creator.userId, request)));
    const winner = results.findIndex(result => result.status === "fulfilled");
    assert.notEqual(winner, -1, "One award request must succeed");
    const duplicate = results[1 - winner];
    assert.ok(duplicate.status === "rejected" && /already been requested/.test(String(duplicate.reason)));
    const submitted = results[winner];
    assert.ok(submitted.status === "fulfilled" && submitted.value.id);
    const adjustmentId = submitted.value.id;
    assert.equal((await settlement.mutate(creator.userId, requests[winner])).id, adjustmentId);
    const loadBonus = () => db.niceJobsWalletAdjustment.findUniqueOrThrow({ where: { id: adjustmentId } });
    const pending = await loadBonus();
    assert.deepEqual([pending.status, pending.jobBonus, pending.amountMinor], ["UNDER_REVIEW", true, 1250n]);
    assert.equal((await adminWallet()).jobBonus?.status, "UNDER_REVIEW");
    assert.equal(await db.niceJobsWalletLedger.count({ where: { adjustmentId } }), 0);
    await assert.rejects(act("ADJUSTMENT_POST", { adjustmentId, revision: pending.revision }));
    await approve(pending.requestId!);
    const credit = command("ADJUSTMENT_POST", { adjustmentId, revision: (await loadBonus()).revision });
    await settlement.mutate(creator.userId, credit);
    await settlement.mutate(creator.userId, credit);
    const participantHistory = await settlement.wallet(earner.userId, wallets[0]);
    assert.deepEqual(participantHistory.ledger.filter(row => row.adjustmentId === adjustmentId)
      .map(row => [row.amountMinor, row.description]), [["1250", "Job bonus · Advisor · Complete the induction"]]);
    console.log("Verified the listed role bonus, independent approval, rejected and concurrent requests, and a single participant credit.");
    const dollarBalance: WalletBalance = [usdWallet.id, "USD", "250"];
    await checkLiabilities(undefined, [advisorBalance("2401250"), mentorBalance("0"), dollarBalance]);
    await checkLiabilities("JOB-DCM", [mentorBalance("0")]);

    const receipt = command("VERIFY_PAYOUT", { statementId, transferReference: "TEST-" + randomUUID(),
      amountMinor: "2400000", currency: "INR" });
    const verified = await settlement.mutate(reviewer.userId, receipt);
    assert.equal((await settlement.mutate(reviewer.userId, receipt)).id, verified.id);
    await checkLiabilities("JOB-001", [advisorBalance("1250"), dollarBalance]);
    const ordinary = await finance.list(directorId, { management: true, divisionId, assignmentId: advisorAssignmentId });
    const paid = ordinary.records.find(row => row.id === wallets[0]);
    assert.ok(paid);
    assert.deepEqual([paid.postedMinor, paid.availableMinor, paid.paidMinor, paid.reservedForPayoutMinor],
      ["1250", "1250", "2400000", "0"]);
    const originalCredit = await db.niceJobsWalletLedger.findUniqueOrThrow({ where: { adjustmentId: bonus.id } });
    const reversal = await act("REVERSAL_CREATE", { ledgerId: originalCredit.id, policyVersionId: usdVersion });
    assert.ok(reversal.id);
    await postApprovedAdjustment(reversal.id);
    await checkLiabilities(undefined, [advisorBalance("1250"), mentorBalance("0"), [usdWallet.id, "USD", "0"]]);
    await checkQueue("payouts", "JOB-001", []);
    await checkQueue("exceptions", "JOB-001", []);

    const walletId = wallets[0];
    const admission = await db.niceJobsAdmission.findUniqueOrThrow({
      where: { companyId_externalAdmissionId: { companyId, externalAdmissionId: "test-admission-0" } },
    });
    const paymentEvent = (eventType: "PAYMENT_REFUNDED" | "PAYMENT_RECEIVED") => db.niceJobsSourceEvent.create({ data: {
      companyId, connectionId: source.id, admissionId: admission.id, referralId: advisorReferralId, eventType,
      externalEventId: randomUUID(), externalTransactionId: randomUUID(), fingerprint: randomUUID(), payload: "{}",
      status: "VERIFIED", currency: "INR", amountMinor: 100n, occurredAt: new Date(),
    } });
    await paymentEvent("PAYMENT_REFUNDED");
    const firstAttempt = command("RECONCILE", { walletId });
    assert.equal((await settlement.mutate(creator.userId, firstAttempt)).status, "FAILURE");
    assert.equal((await settlement.mutate(creator.userId, firstAttempt)).status, "FAILURE");
    const failures = { walletId, code: "RECONCILIATION_FAILED" };
    const first = await db.niceJobsFinanceException.findFirstOrThrow({ where: failures });
    assert.equal((await act("RECONCILE", { walletId })).status, "FAILURE");
    const latest = await db.niceJobsFinanceException.findFirstOrThrow({ where: { ...failures, id: { not: first.id } } });
    await checkQueue("exceptions", "JOB-001", [latest.id]);
    await checkQueue("exceptions", "JOB-DCM", []);
    await paymentEvent("PAYMENT_RECEIVED");
    assert.equal((await act("RECONCILE", { walletId })).status, "SUCCESS");
    await checkQueue("exceptions", "JOB-001", []);
    assert.equal(await db.niceJobsFinanceException.count({ where: failures }), 2);
    console.log("Verified wallet liabilities by currency and partner across credits, adjustments, reversal, settlement and receipt replay.");
    console.log("Verified scoped pending queues, payout receipt, and the latest reconciliation after retries and recovery.");
  }
  console.log("Verified cross-role credits, refunds, independently approved settlement and replayed internal payout request.");
  return { activateVersion, mentorAssignment: jobs[1].assignment, earnerPersonId: earner.personId,
    mentorTemplateId: jobs[1].job.templateId, payoutId: intent.id, checkReceiptAndReconciliation };
}
