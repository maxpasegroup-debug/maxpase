import { qualifyingAdmissions, verifiedNetPayment } from "./qualifying-admissions";
import { independentAdmissionReviewer } from "./independent-review";
import { createHash } from "node:crypto";
import { z } from "zod";
import { PrismaClient, Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError, createNiceJobsFinanceAccessContext, type AgentConstraint } from "@server/services/authorization/engine";
import { createOperationsService } from "@server/services/domain/operations-service";
import { operationalEvent, notify } from "@server/services/domain/operational-events";
import { createEmployeeService, dayBounds } from "./employee";
import { followingCalendarMonth } from "./monthly-target-history";
import { NiceJobsError } from "./input";
import { financeCommand, financeQuery, financeRecordQuery, walletListQuery, financeKinds, incentivePolicy, calculateAmount, type IncentivePolicy } from "./finance-input";
import { boundedMoney, compareDecimal, toMinor } from "./money";
import { assignmentJobBonus } from "./job-bonus";
import { approvedPayoutsWhere, dashboardPayoutPermissions } from "./approved-payouts";
import { financeAttentionPermissions, pendingEarningFilter, pendingAdjustmentFilter, pendingSettlementFilter, pendingPayoutFilter } from "./finance-attention";
import { failedReconciliationIds } from "./failed-reconciliations";
import { opportunityAssignments } from "./executive-outcomes";
import { dashboardLiabilityPermissions, readLiabilityWalletPage } from "./incentive-liabilities";
import { managementDivisionIds } from "./management-scope";
import { financialRead, financialResource, type FinancialResource } from "./finance-access";
import { metricResult, sourceAuthorized, authorizedEvidence } from "./performance-evidence";
import { workerEarningState } from "./earnings-state";
import { monthlyRecognition } from "./monthly-incentive";
import { admissionAmount } from "./marginal-milestone";
import { opportunityProfile } from "./opportunity-configuration";
import { partnerProgrammeIssues } from "./partner-programme";

type DB = Prisma.TransactionClient;
const versionInclude = { policy: true } satisfies Prisma.NiceJobsIncentiveVersionInclude;
type Version = Prisma.NiceJobsIncentiveVersionGetPayload<{ include: typeof versionInclude }>;
export type FinanceRecord = { statementId?: string; id: string; name: string; status: string; revision: number; currency?: string; amountMinor?: string | null; assignmentId?: string; walletId?: string; versionId?: string; snapshotId?: string; admissionId?: string; requestId?: string | null; periodStart?: Date; periodEnd?: Date; definition?: IncentivePolicy; detail?: string; privateNote?: string | null; approvals?: { id: string; status: string; name: string; comment: string | null; canDecide: boolean }[]; capabilities: string[] };
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function fail(message: string): never { throw new NiceJobsError(message); }

export function createFinanceService(client: PrismaClient = prisma, now: () => Date = () => new Date()) {
  const employee = createEmployeeService(client, now).internal, operations = createOperationsService(client, createNiceJobsFinanceAccessContext);
  const financeBoundary = (db: DB, userId: string, constraint?: AgentConstraint) => employee.boundary(db, userId, constraint, createNiceJobsFinanceAccessContext);
  type Boundary = Awaited<ReturnType<typeof employee.boundary>>;
  async function requireScope(b: Boundary, divisionId: string, capability: string) {
    if (!b.ctx.nodes.some(n => n.id === divisionId && n.parentId === b.company.id && n.type === "DIVISION" && n.status === "ACTIVE")) throw new AccessError("Financial scope unavailable");
    await b.ctx.requireAccess(capability, { organizationId: divisionId });
  }
  async function version(db: DB, b: Boundary, id: string, capability: string) {
    const v = await db.niceJobsIncentiveVersion.findFirst({ where: { id, policy: { companyId: b.company.id, jobVersion: { template: { productId: b.product.id } } } }, include: versionInclude });
    if (!v) throw new AccessError("Incentive policy unavailable");
    await requireScope(b, v.policy.divisionId, "nicejobs.finance.policy.read");
    await requireScope(b, v.policy.divisionId, capability);
    return v;
  }
  async function validatePolicy(db: DB, b: Boundary, p: IncentivePolicy) {
    await requireScope(b, p.divisionId, "nicejobs.finance.policy.manage");
    if (p.sourceVersionId) {
      const source = await db.niceJobsIncentiveVersion.findFirst({ where: { id: p.sourceVersionId, publishedAt: { not: null }, status: { in: ["PUBLISHED", "ARCHIVED"] }, policy: { companyId: b.company.id, jobVersion: { template: { productId: b.product.id } } } }, select: { policy: { select: { divisionId: true } } } });
      if (!source) throw new AccessError("Plan source unavailable");
      await requireScope(b, source.policy.divisionId, "nicejobs.finance.policy.read");
    }
    const f = await db.niceJobsPerformanceVersion.findFirst({ where: { id: p.frameworkVersionId, status: "PUBLISHED", publishedAt: { not: null }, framework: { companyId: b.company.id, divisionId: p.divisionId, jobVersionId: p.jobVersionId } }, include: { framework: true } });
    if (!f || !await db.niceJobsVersion.findFirst({ where: { id: p.jobVersionId, publishedAt: { not: null }, template: { companyId: b.company.id, productId: b.product.id }, areas: { some: { divisionId: p.divisionId } } } })) throw new AccessError("Published scoped job and performance framework required");
    const metrics = z.object({ metrics: z.array(metricResult.shape.metric) }).passthrough().parse(JSON.parse(f.definition)).metrics;
    const m = metrics.find(m => m.key === p.metricKey && m.active);
    if (!m || (p.rule.type === "PER_UNIT" || p.rule.type === "MARGINAL_MILESTONE" || p.rule.type === "ADMISSION_BONUS" || p.rule.type === "MONTHLY_CUMULATIVE") && m.method !== "COUNT") fail("An active compatible canonical metric is required");
    if ((p.rule.type === "MARGINAL_MILESTONE" || p.rule.type === "ADMISSION_BONUS" || p.rule.type === "MONTHLY_CUMULATIVE") && compareDecimal(p.eligibility.minimumActual, "1") > 0) fail("Admission plans require an eligibility minimum of at most one qualifying admission");
    if (p.rule.type === "MARGINAL_MILESTONE" || p.rule.type === "ADMISSION_BONUS" || p.rule.type === "MONTHLY_CUMULATIVE") {
      if (!p.eligibility.requireActive) fail("Admission incentives require an active readiness-backed assignment");
      const job = await db.niceJobsVersion.findUniqueOrThrow({ where: { id: p.jobVersionId }, select: { engagement: true, configuration: true } });
      const profile = opportunityProfile(job.configuration);
      if (job.engagement !== "INDEPENDENT_PARTNER" || !profile?.capacity || profile.capacity.currency !== p.currency || (await partnerProgrammeIssues(db, b.company.id, profile)).length) fail("A published, approved partner programme and qualifying payment rule are required");
    }
    if (p.rule.type === "MONTHLY_CUMULATIVE" && p.rule.sharedJobVersionIds.length) {
      const ids = p.rule.sharedJobVersionIds;
      if (!ids.includes(p.jobVersionId)) fail("The published shared scope must include this job version");
      const jobs = await db.niceJobsVersion.findMany({ where: { id: { in: ids }, publishedAt: { not: null },
        engagement: "INDEPENDENT_PARTNER", template: { companyId:b.company.id, productId:b.product.id } },
        select: { id:true, configuration:true } });
      if (jobs.length !== ids.length || jobs.some(job => opportunityProfile(job.configuration)?.capacity?.currency !== p.currency))
        fail("Shared monthly scope requires published, same-company partner opportunities with matching currency");
    }
    for (const [id, permission] of [[p.approvalControlPointId, "nicejobs.finance.incentive.approve"], [p.settlementControlPointId, "nicejobs.finance.settlement.approve"], ...(p.adjustmentControlPointId ? [[p.adjustmentControlPointId, "nicejobs.finance.adjustment.approve"]] : [])]) {
      const point = await db.controlPoint.findFirst({ where: { id, organizationId: p.divisionId, projectId: null, status: "ACTIVE", allowSelfApproval: false, kind: { in: ["APPROVAL", "HUMAN_DECISION"] }, requiredPermission: permission }, include: { rules: true } });
      if (!point?.rules.length || point.rules.some(r => r.requiredPermission !== permission)) fail("Configure an independent scoped financial approval chain");
    }
  }
  async function assignment(db: DB, b: Boundary, id: string, capability: string, active = false) {
    const a = await db.niceJobsAssignment.findUnique({ where: { id }, include: employee.assignmentInclude });
    if (!a || a.profile.companyId !== b.company.id || a.version.template.productId !== b.product.id || a.division.parentId !== b.company.id) throw new AccessError("Financial assignment unavailable");
    for (const key of ["nicejobs.workspace.read", "person.read", capability]) await requireScope(b, a.divisionId, key);
    if (active) await employee.active(db, b, a);
    return a;
  }
  async function target(db: DB, b: Boundary, type: FinancialResource, id: string, capability: string) {
    const t = await financialRead(db, b.ctx, type, id);
    if (t.companyId !== b.company.id) throw new AccessError("Financial company unavailable");
    await requireScope(b, t.organizationId, capability);
    return t;
  }
  async function applicable(db: DB, v: Version, assignmentId: string, at?: Date) {
    const a = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
    if (a.divisionId !== v.policy.divisionId || a.versionId !== v.policy.jobVersionId || !v.publishedAt || v.status !== "PUBLISHED" && v.status !== "ARCHIVED") fail("Published same-job policy required");
    if (at && (at < v.effectiveAt || v.expiresAt && at >= v.expiresAt || await db.niceJobsIncentiveVersion.count({ where: { policyId: v.policyId, publishedAt: { not: null }, number: { gt: v.number }, effectiveAt: { lte: at } } }))) fail("A different policy applies to this period");
    return incentivePolicy.parse(JSON.parse(v.definition));
  }
  async function sourceProof(db: DB, b: Boundary, snapshotId: string, p: IncentivePolicy, historical = false) {
    const s = await db.niceJobsPerformanceSnapshot.findUnique({ where: { id: snapshotId }, include: { assignment: { include: employee.assignmentInclude }, correction: true } });
    if (!s || s.frameworkVersionId !== p.frameworkVersionId || s.assignment.divisionId !== p.divisionId || s.assignment.versionId !== p.jobVersionId || s.assignment.profile.companyId !== b.company.id || s.assignment.version.template.productId !== b.product.id || !historical && s.correction) fail("Current compatible performance snapshot required");
    await requireScope(b, s.assignment.divisionId, historical && s.assignment.profile.personId === b.personId ? "nicejobs.performance.self.read" : "nicejobs.performance.read");
    const result = z.array(metricResult).max(30).parse(JSON.parse(s.results)).find(r => r.metric.key === p.metricKey);
    if (!result || historical && s.assignment.profile.personId === b.personId && result.metric.visibility !== "WORKER" || !sourceAuthorized(b.ctx, s.assignment, result.metric.source)) throw new AccessError("Financial source evidence unavailable");
    const visible = await authorizedEvidence(db, b.ctx, s.assignment, b.company.id, result.evidence, now());
    if (visible.length !== result.evidence.length) throw new AccessError("Financial supporting evidence unavailable");
    return { s, result };
  }
  async function admissionProof(db: DB, b: Boundary, admissionId: string, p: IncentivePolicy) {
    const person = { select: { personId: true } } as const;
    const a = await db.niceJobsAdmission.findUnique({ where: { id: admissionId }, include: { verifiedBy: person, recordedBy: person, referral: { include: { assignment: { include: employee.assignmentInclude }, version: true } } } });
    if (!a || a.companyId !== b.company.id || a.referral.companyId !== b.company.id || a.referral.assignment.versionId !== p.jobVersionId || a.referral.assignment.divisionId !== p.divisionId || a.referral.versionId !== p.jobVersionId || a.status !== "VERIFIED" || !a.verifiedAt || a.verifiedByUserId === a.recordedByUserId || !a.verificationEvidenceReference?.trim() ||
        a.referral.assignment.profile.companyId !== b.company.id || a.referral.assignment.version.template.productId !== b.product.id || a.referral.assignment.version.template.companyId !== b.company.id ||
        !independentAdmissionReviewer(a.verifiedBy?.personId, a.recordedBy.personId, a.referral.assignment.profile.personId)) throw new AccessError("Independently verified scoped admission required");
    await requireScope(b, p.divisionId, "nicejobs.finance.reconcile");
    const profile = opportunityProfile(a.referral.version.configuration), rule = profile?.capacity;
    if (!rule || rule.currency !== p.currency || !a.referral.version.publishedAt) fail("Approved opportunity payment configuration is unavailable");
    const events = await db.niceJobsSourceEvent.findMany({ where: { admissionId, companyId: b.company.id, status: "VERIFIED", eventType: { in: ["PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "ADMISSION_CANCELLED"] } }, select: { id: true, eventType: true, amountMinor: true, currency: true, externalTransactionId: true } });
    if (events.some(e => e.eventType === "ADMISSION_CANCELLED")) fail("Admission was cancelled; review any posted credit for an authorized reversal");
    const net = verifiedNetPayment(events, rule.currency);
    if (net === null) fail("Verified payment evidence is incomplete or duplicated");
    if (net < BigInt(rule.qualifyingPaymentMinor)) fail("Net verified payment does not meet the approved qualifying condition");
    return { admission: a, events, net, qualifyingPaymentMinor: rule.qualifyingPaymentMinor };
  }
  async function monthlyPosting(db: DB, b: Boundary, policy: IncentivePolicy, versionId: string, proof: Awaited<ReturnType<typeof admissionProof>>) {
    if (policy.rule.type !== "MONTHLY_CUMULATIVE") fail("Choose a cumulative monthly admission policy");
    const { admission } = proof;
    return monthlyRecognition(db, {
      stage: "post", rule: policy.rule, versionId, jobVersionId: policy.jobVersionId, currency: policy.currency,
      companyId: b.company.id, productId: b.product.id, personId: admission.referral.assignment.profile.personId,
      admissionId: admission.id, verifiedAt: admission.verifiedAt!,
      requireScope: divisionId => requireScope(b, divisionId, "nicejobs.finance.reconcile")
    });
  }
  async function recalculateCycle(db: DB,b:Boundary,earningId:string) {
    const source = await db.niceJobsIncentiveEarning.findUniqueOrThrow({where:{id:earningId},include:{
      assignment:{include:{profile:true}},policyVersion:{include:versionInclude},admission:true
    }});
    const admission = source.admission;
    const p = await applicable(db,source.policyVersion,source.assignmentId);
    if (source.status!=="POSTED" || p.rule.type!=="MONTHLY_CUMULATIVE" || !admission?.verifiedAt || admission.companyId!==b.company.id)
      fail("Choose a recorded cumulative monthly admission earning");
    const calc = await monthlyRecognition(db,{rule:p.rule,versionId:source.policyVersionId,jobVersionId:source.assignment.versionId,
      currency:source.currency,companyId:b.company.id,productId:b.product.id,personId:source.assignment.profile.personId,
      admissionId:admission.id,verifiedAt:admission.verifiedAt,stage:"reconcile",
      requireScope:async id=>{await requireScope(b,id,"nicejobs.finance.reconcile");}});
    return {source,p,calc};
  }
  async function balance(db: DB, walletId: string) {
    const [posted, reserved, pending, paid] = await Promise.all([
      db.niceJobsWalletLedger.aggregate({ where: { walletId }, _sum: { amountMinor: true } }),
      db.niceJobsSettlementStatement.aggregate({ where: { walletId, status: "REVIEW", period: { status: { in: ["OPEN", "REVIEW", "APPROVAL_GRANTED"] } } }, _sum: { amountMinor: true } }),
      db.niceJobsIncentiveEarning.aggregate({ where: { assignment: { wallets: { some: { id: walletId } } }, currency: (await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId }, select: { currency: true } })).currency, status: { in: ["CALCULATED", "UNDER_REVIEW", "APPROVED"] }, eligibility: "ELIGIBLE" }, _sum: { amountMinor: true } }),
      db.niceJobsSettlementStatement.aggregate({ where: { walletId, status: "APPROVED", payout: { receipt: { isNot: null } } }, _sum: { amountMinor: true } })
    ]);
    const postedMinor = boundedMoney(posted._sum.amountMinor ?? 0n), reservedMinor = boundedMoney(reserved._sum.amountMinor ?? 0n), pendingMinor = boundedMoney(pending._sum.amountMinor ?? 0n);
    const settlement = await db.niceJobsSettlementStatement.aggregate({ where: { walletId, status: "APPROVED" }, _sum: { amountMinor: true } });
    return { postedMinor: postedMinor.toString(), reservedMinor: reservedMinor.toString(), availableMinor: boundedMoney(postedMinor - reservedMinor).toString(), pendingMinor: pendingMinor.toString(), transferredMinor: (paid._sum.amountMinor ?? 0n).toString(), reservedForPayoutMinor: boundedMoney((settlement._sum.amountMinor ?? 0n) - (paid._sum.amountMinor ?? 0n)).toString() };
  }
  async function post(db: DB, b: Boundary, walletId: string, data: Omit<Prisma.NiceJobsWalletLedgerUncheckedCreateInput, "walletId" | "actorUserId" | "currency">) {
    const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId } });
    if (w.status !== "OPEN") fail("Wallet is not open");
    const amount = BigInt(data.amountMinor);
    const totals = await balance(db, w.id);
    boundedMoney(BigInt(totals.postedMinor) + amount);
    if (!amount || BigInt(totals.availableMinor) + amount < 0n) fail("Insufficient unreserved wallet funds");
    // Competing postings must write the same wallet in their transaction.
    await db.niceJobsWallet.update({ where: { id: w.id, revision: w.revision }, data: { revision: { increment: 1 } } });
    return db.niceJobsWalletLedger.create({ data: { ...data, walletId: w.id, currency: w.currency, actorUserId: b.userId, createdAt: now() } });
  }
  async function approval(db: DB, b: Boundary, type: FinancialResource, id: string, controlPointId: string, idempotencyKey: string, reason: string) {
    const t = await financialResource(db, type, id);
    return operations.createRequest(b.userId, { organizationId: t.organizationId, resourceType: type, resourceId: id, controlPointId, title: "Financial review", description: reason, idempotencyKey }, undefined, db);
  }
  async function authority(db: DB, id: string | null) {
    if (!id || !await operations.approvedAuthority(db, id)) throw new AccessError("Current independent human approval required");
    const r = await db.operationalRequest.findUniqueOrThrow({ where: { id } });
    if (r.siaId || r.status !== "APPROVED") throw new AccessError("Human financial approval required");
  }
  async function announce(db: DB, b: Boundary, walletId: string, reference: string) {
    const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId }, include: { assignment: { include: { profile: true } } } });
    const users = await db.user.findMany({ where: { personId: w.assignment.profile.personId, status: "ACTIVE" }, select: { id: true }, take: 26 });
    if (users.length > 25) fail("Financial notification recipient limit exceeded");
    for (const u of users) {
      const ctx = await createNiceJobsFinanceAccessContext(u.id, db, undefined, { organizationId: b.company.id });
      if (!ctx.organizationIds("nicejobs.finance.self.read").includes(w.assignment.divisionId) || !ctx.organizationIds("notification.read").includes(w.assignment.divisionId)) continue;
      await notify(db, b.userId, u.id, { organizationId: w.assignment.divisionId, resourceType: "NICE_JOBS_WALLET", resourceId: w.id }, "NICE_JOBS_FINANCE", "Wallet activity available", "Open your wallet to review the recorded change.", reference + ":" + u.id);
    }
  }
  async function postTrackerAdmission(db: DB, userId: string, source: {
    assignmentId: string; divisionId: string; trackerParticipantId: string; amountMinor: bigint; reference: string; description: string;
  }) {
    const b = await financeBoundary(db, userId);
    await requireScope(b, source.divisionId, "nicejobs.finance.wallet.post");
    const key = { assignmentId: source.assignmentId, currency: "INR" };
    let wallet = await db.niceJobsWallet.findUnique({ where: { assignmentId_currency: key } });
    if (!wallet) {
      await requireScope(b, source.divisionId, "nicejobs.finance.wallet.open");
      wallet = await db.niceJobsWallet.create({ data: { ...key, creatorUserId: userId } });
    }
    await post(db, b, wallet.id, { type: "CREDIT", trackerParticipantId: source.trackerParticipantId,
      amountMinor: source.amountMinor, reference: source.reference, description: source.description });
    await announce(db, b, wallet.id, source.reference);
  }
  async function submitAdjustment(db: DB, b: Boundary, id: string, revision: number, policy: IncentivePolicy, key: string, reason: string) {
    if (!policy.adjustmentControlPointId || !policy.settlement.allowAdjustments) fail("Adjustment approval is not configured");
    const request = await approval(db, b, "NICE_JOBS_ADJUSTMENT", id, policy.adjustmentControlPointId, key, reason);
    await db.niceJobsWalletAdjustment.update({ where: { id, revision }, data: { status: "UNDER_REVIEW", requestId: request.id, revision: { increment: 1 } } });
    await operations.submitRequest(b.userId, request.id, db);
  }
  async function recordException(db: DB, b: Boundary, divisionId: string, code: string, summary: string, reference: string, walletId?: string) {
    const existing = await db.niceJobsFinanceException.findUnique({ where: { reference } });
    if (existing) return existing;
    const exception = await db.niceJobsFinanceException.create({ data: { companyId: b.company.id, divisionId, code, summary, reference, walletId, actorUserId: b.userId } });
    await operationalEvent(db, { actorUserId: b.userId, organizationId: divisionId, action: "nicejobs.finance.exception_recorded", entityType: "NiceJobsFinanceException", entityId: exception.id, result: "FAILURE", reference: "finance-exception-event:" + exception.id, metadata: { code } });
    return exception;
  }
  async function mutate(userId: string, raw: unknown) {
    const c = financeCommand.parse(raw), fingerprint = hash(c), reference = "nicejobs.finance:" + userId + ":" + c.idempotencyKey;
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId);
      let scope: string, id = "", walletId: string | undefined, outcome: "SUCCESS" | "FAILURE" = "SUCCESS";
      const v = "versionId" in c ? await version(db, b, c.versionId, c.operation === "POLICY_REVIEW" ? "nicejobs.finance.policy.review" : c.operation === "POLICY_PUBLISH" ? "nicejobs.finance.policy.publish" : "nicejobs.finance.policy.manage") : "policyVersionId" in c ? await version(db, b, c.policyVersionId, c.operation === "CALCULATE" || c.operation === "CALCULATE_ADMISSION" ? "nicejobs.finance.calculate" : c.operation === "SETTLEMENT_CREATE" ? "nicejobs.finance.settlement.create" : c.operation === "WALLET_OPEN" ? "nicejobs.finance.wallet.open" : "nicejobs.finance.wallet.adjust") : null;
      const earning = "earningId" in c ? await db.niceJobsIncentiveEarning.findUnique({ where: { id: c.earningId }, include: { policyVersion: { include: versionInclude } } }) : null;
      const adjustment = "adjustmentId" in c ? await db.niceJobsWalletAdjustment.findUnique({ where: { id: c.adjustmentId }, include: { policyVersion: { include: versionInclude }, reversalProposal: { include: { ledger: true } } } }) : null;
      const period = "periodId" in c ? await db.niceJobsSettlementPeriod.findUnique({ where: { id: c.periodId }, include: { policyVersion: { include: versionInclude } } }) : null;
      const statement = "statementId" in c ? await db.niceJobsSettlementStatement.findUnique({ where: { id: c.statementId }, include: { period: true, debit: true } }) : null;
      const original = "ledgerId" in c ? await db.niceJobsWalletLedger.findUnique({ where: { id: c.ledgerId } }) : null;
      if (c.operation === "POLICY_CREATE") { scope = c.payload.divisionId; await validatePolicy(db, b, c.payload); }
      else if (c.operation.startsWith("POLICY") || c.operation === "SETTLEMENT_CREATE") { if (!v) throw new AccessError("Policy unavailable"); scope = v.policy.divisionId; }
      else if (c.operation === "WALLET_OPEN") { const a = await assignment(db, b, c.assignmentId, "nicejobs.finance.wallet.open", true); scope = a.divisionId; await applicable(db, v!, a.id); }
      else if (c.operation === "CALCULATE") { const proof = await sourceProof(db, b, c.snapshotId, incentivePolicy.parse(JSON.parse(v!.definition))); scope = (await assignment(db, b, proof.s.assignmentId, "nicejobs.finance.calculate")).divisionId; }
      else if (c.operation === "CALCULATE_ADMISSION") { const p = incentivePolicy.parse(JSON.parse(v!.definition)); await admissionProof(db, b, c.admissionId, p); scope = p.divisionId; await requireScope(b, scope, "nicejobs.finance.calculate"); }
      else if (earning) { scope = (await target(db, b, "NICE_JOBS_EARNING", earning.id, c.operation === "EARNING_POST" ? "nicejobs.finance.wallet.post" : c.operation === "MONTHLY_RECONCILE" ? "nicejobs.finance.wallet.adjust" : "nicejobs.finance.calculate")).organizationId; id = earning.id; if (c.operation === "EARNING_POST") await authority(db, earning.requestId); }
      else if (adjustment) { scope = (await target(db, b, "NICE_JOBS_ADJUSTMENT", adjustment.id, c.operation === "ADJUSTMENT_POST" ? "nicejobs.finance.wallet.post" : "nicejobs.finance.wallet.adjust")).organizationId; id = adjustment.id; if (c.operation === "ADJUSTMENT_POST") { await authority(db, adjustment.requestId); if (adjustment.reversalProposal) await requireScope(b, scope, "nicejobs.finance.wallet.reverse"); } }
      else if (period) { scope = (await target(db, b, "NICE_JOBS_SETTLEMENT", period.id, "nicejobs.finance.settlement.create")).organizationId; id = period.id; if (c.operation === "SETTLEMENT_POST") await authority(db, period.requestId); }
      else if (statement) { scope = (await target(db, b, "NICE_JOBS_STATEMENT", statement.id, c.operation === "VERIFY_PAYOUT" ? "nicejobs.finance.reconcile" : "nicejobs.finance.payout.request")).organizationId; await authority(db, statement.period.requestId); id = statement.id; }
      else if (original) { walletId = original.walletId; scope = (await target(db, b, "NICE_JOBS_WALLET", walletId, "nicejobs.finance.wallet.reverse")).organizationId; }
      else if ("walletId" in c && c.operation !== "STATEMENT_GENERATE") { walletId = c.walletId; scope = (await target(db, b, "NICE_JOBS_WALLET", c.walletId, c.operation === "RECONCILE" ? "nicejobs.finance.reconcile" : "nicejobs.finance.wallet.adjust")).organizationId; }
      else if (c.operation === "DECIDE") { const r = await db.operationalRequest.findUniqueOrThrow({ where: { id: c.requestId } }); if (!["NICE_JOBS_EARNING", "NICE_JOBS_ADJUSTMENT", "NICE_JOBS_SETTLEMENT"].includes(r.resourceType) || !await db.siaApproval.findFirst({ where: { id: c.approvalId, requestId: r.id, approverUserId: userId } })) throw new AccessError("Assigned financial approval required"); scope = (await target(db, b, r.resourceType as FinancialResource, r.resourceId, r.resourceType === "NICE_JOBS_EARNING" ? "nicejobs.finance.incentive.approve" : r.resourceType === "NICE_JOBS_SETTLEMENT" ? "nicejobs.finance.settlement.approve" : "nicejobs.finance.adjustment.approve")).organizationId; id = r.resourceId; }
      else throw new AccessError("Financial resource unavailable");
      if ("privateNote" in c && c.privateNote) await requireScope(b, scope, "nicejobs.finance.private");
      if (c.operation === "JOB_BONUS_CREATE") await db.$queryRaw`SELECT id FROM "NiceJobsWallet" WHERE id = ${c.walletId} FOR UPDATE`;
      const previous = await db.operationalEvent.findUnique({ where: { reference } });
      if (previous) { const metadata = JSON.parse(previous.metadata ?? "{}"); if (metadata.fingerprint !== fingerprint) fail("Financial replay mismatch"); return { id: previous.entityId, status: metadata.outcome === "FAILURE" ? "FAILURE" as const : "SUCCESS" as const }; }
      if ("revision" in c && (earning ?? adjustment ?? period ?? v)?.revision !== c.revision) fail("Record changed; refresh before saving");
      if (c.operation === "POLICY_CREATE") {
        const p = await db.niceJobsIncentivePolicy.create({ data: { companyId: b.company.id, divisionId: c.payload.divisionId, jobVersionId: c.payload.jobVersionId, name: c.payload.name } });
        id = (await db.niceJobsIncentiveVersion.create({ data: { policyId: p.id, number: 1, ownerUserId: userId, currency: c.payload.currency, effectiveAt: new Date(c.payload.effectiveAt), expiresAt: c.payload.expiresAt ? new Date(c.payload.expiresAt) : null, definition: JSON.stringify(c.payload) } })).id;
      } else if (c.operation === "POLICY_EDIT") {
        if (v!.status !== "DRAFT" || c.payload.divisionId !== v!.policy.divisionId || c.payload.jobVersionId !== v!.policy.jobVersionId || c.payload.currency !== v!.currency) fail("Only same-scope same-currency drafts may be edited");
        if (c.payload.sourceVersionId === v!.id) fail("A policy cannot use itself as its source");
        await validatePolicy(db, b, c.payload); id = v!.id;
        await db.niceJobsIncentiveVersion.update({ where: { id, revision: c.revision }, data: { definition: JSON.stringify(c.payload), effectiveAt: new Date(c.payload.effectiveAt), expiresAt: c.payload.expiresAt ? new Date(c.payload.expiresAt) : null, reviewerUserId: null, reviewedAt: null, revision: { increment: 1 } } });
      } else if (c.operation === "POLICY_VERSION") {
        const last = await db.niceJobsIncentiveVersion.findFirst({ where: { policyId: v!.policyId }, orderBy: { number: "desc" } });
        if (!v!.publishedAt || last?.id !== v!.id) fail("Create a new version from the latest published policy");
        id = (await db.niceJobsIncentiveVersion.create({ data: { policyId: v!.policyId, number: v!.number + 1, ownerUserId: userId, currency: v!.currency, effectiveAt: v!.effectiveAt, expiresAt: v!.expiresAt, definition: v!.definition } })).id;
      } else if (["POLICY_SUBMIT", "POLICY_REVIEW", "POLICY_PUBLISH", "POLICY_ARCHIVE"].includes(c.operation) && "versionId" in c) {
        id = v!.id; const p = incentivePolicy.parse(JSON.parse(v!.definition));
        if (c.operation === "POLICY_SUBMIT") { if (v!.status !== "DRAFT") fail("Draft policy required"); await validatePolicy(db, b, p); }
        if (c.operation === "POLICY_REVIEW") { if (v!.status !== "REVIEW" || (await db.user.findUniqueOrThrow({ where: { id: v!.ownerUserId }, select: { personId: true } })).personId === b.personId) fail("Independent human policy review required"); }
        if (c.operation === "POLICY_PUBLISH") {
          if (v!.status !== "REVIEW" || !v!.reviewerUserId || !v!.reviewedAt) fail("Reviewed policy required");
          const reviewer = await createNiceJobsFinanceAccessContext(v!.reviewerUserId, db, undefined, { organizationId: b.company.id });
          await reviewer.requireAccess("nicejobs.finance.policy.review", { organizationId: scope });
          await validatePolicy(db, b, p);
          const last = await db.niceJobsIncentiveVersion.findFirst({ where: { policyId: v!.policyId, publishedAt: { not: null } }, orderBy: { number: "desc" } });
          if (last && v!.effectiveAt <= last.effectiveAt) fail("New policy versions require a later effective date");
        }
        if (c.operation === "POLICY_ARCHIVE" && v!.status !== "PUBLISHED") fail("Published policy required");
        await db.niceJobsIncentiveVersion.update({ where: { id, revision: c.revision }, data: { status: c.operation === "POLICY_PUBLISH" ? "PUBLISHED" : c.operation === "POLICY_ARCHIVE" ? "ARCHIVED" : "REVIEW", ...(c.operation === "POLICY_REVIEW" ? { reviewerUserId: userId, reviewedAt: now() } : {}), ...(c.operation === "POLICY_PUBLISH" ? { publishedAt: now() } : {}), revision: { increment: 1 } } });
      } else if (c.operation === "WALLET_OPEN") {
        id = (await db.niceJobsWallet.upsert({ where: { assignmentId_currency: { assignmentId: c.assignmentId, currency: v!.currency } }, update: {}, create: { assignmentId: c.assignmentId, currency: v!.currency, creatorUserId: userId } })).id;
      } else if (c.operation === "CALCULATE") {
        const p = incentivePolicy.parse(JSON.parse(v!.definition)), { s, result } = await sourceProof(db, b, c.snapshotId, p);
        if (p.rule.type === "MARGINAL_MILESTONE" || p.rule.type === "ADMISSION_BONUS" || p.rule.type === "MONTHLY_CUMULATIVE") fail("Performance snapshots cannot create admission incentives");
        await applicable(db, v!, s.assignmentId, s.periodStart);
        if (v!.status !== "PUBLISHED" || s.periodEnd > now() || p.expiresAt && s.periodEnd > new Date(p.expiresAt)) fail("Current published policy and closed compatible period required");
        let eligibility = "ELIGIBLE", reason = "Configured eligibility passed";
        if (p.eligibility.requireActive) { try { await employee.active(db, b, s.assignment); } catch (e) { if (!(e instanceof AccessError)) throw e; eligibility = "INELIGIBLE"; reason = "Assignment is not active and readiness-backed"; } }
        if (p.eligibility.excludedPipStatuses.length) { await requireScope(b, scope, "nicejobs.pip.read"); if (await db.niceJobsPip.count({ where: { assignmentId: s.assignmentId, status: { in: p.eligibility.excludedPipStatuses }, startAt: { lt: s.periodEnd }, reviewAt: { gte: s.periodStart } } })) { eligibility = "INELIGIBLE"; reason = "Configured eligibility exclusion applies"; } }
        const actual = result.actual === null ? null : String(result.actual);
        if (!actual || !result.evidenceCount || !result.evidence.length || result.status === "NOT_MEASURED" || !p.eligibility.allowedStatuses.includes(result.status) || compareDecimal(actual, p.eligibility.minimumActual) < 0) { eligibility = "INELIGIBLE"; reason = "Configured threshold or recorded evidence requirement not met"; }
        const calculation = eligibility === "ELIGIBLE" ? calculateAmount(p, actual!) : { amountMinor: null, reason };
        if (eligibility === "ELIGIBLE" && calculation.amountMinor === null) eligibility = "NOT_CONFIGURED";
        const prior = await db.niceJobsIncentiveEarning.findFirst({ where: { assignmentId: s.assignmentId, policyId: v!.policyId, periodStart: s.periodStart, periodEnd: s.periodEnd, snapshotId: { not: null } } });
        if (prior) { if (prior.snapshotId !== s.id || prior.policyVersionId !== v!.id) fail("This policy period already has an immutable calculation; use an approved correction"); id = prior.id; }
        else id = (await db.niceJobsIncentiveEarning.create({ data: { assignmentId: s.assignmentId, policyId: v!.policyId, policyVersionId: v!.id, snapshotId: s.id, periodStart: s.periodStart, periodEnd: s.periodEnd, currency: v!.currency, amountMinor: calculation.amountMinor === null ? null : BigInt(calculation.amountMinor), eligibility, calculation: JSON.stringify({ policyVersionId: v!.id, policyHash: hash(p), snapshotId: s.id, snapshotHash: hash(s.results), policy: p, metric: result.metric, evidence: result.evidence, evidenceCount: result.evidenceCount, sampled: result.sampled, currency: v!.currency, calculatedAt: now().toISOString(), metricKey: p.metricKey, actual, result: calculation, eligibility, reason }), creatorUserId: userId } })).id;
        if (eligibility !== "ELIGIBLE") await recordException(db, b, scope, eligibility === "NOT_CONFIGURED" ? "RULE_NOT_CONFIGURED" : "CALCULATION_NOT_PAYABLE", "Recorded calculation has no payable result; review its authorized policy and evidence.", "finance-calculation-exception:" + id);
      } else if (c.operation === "CALCULATE_ADMISSION") {
        const p = incentivePolicy.parse(JSON.parse(v!.definition));
        if (p.rule.type !== "MARGINAL_MILESTONE" && p.rule.type !== "ADMISSION_BONUS" && p.rule.type !== "MONTHLY_CUMULATIVE") fail("An approved admission policy is required");
        if (p.rule.type !== "MONTHLY_CUMULATIVE") await db.niceJobsIncentivePolicy.update({ where: { id: v!.policyId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
        await db.niceJobsAdmission.update({ where: { id: c.admissionId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
        const proof = await admissionProof(db, b, c.admissionId, p);
        const a = proof.admission.referral.assignment;
        await assignment(db, b, a.id, "nicejobs.finance.calculate", true);
        if (p.eligibility.excludedPipStatuses.length && await db.niceJobsPip.count({ where: { assignmentId: a.id, status: { in: p.eligibility.excludedPipStatuses }, startAt: { lte: proof.admission.verifiedAt! }, reviewAt: { gte: proof.admission.verifiedAt! } } })) fail("Configured improvement-plan exclusion applies");
        await applicable(db, v!, a.id, proof.admission.verifiedAt!);
        if (v!.status !== "PUBLISHED" || !v!.publishedAt || proof.admission.verifiedAt! < v!.publishedAt) fail("Published policy must precede admission verification");
        const prior = await db.niceJobsIncentiveEarning.findUnique({ where: { admissionId: c.admissionId } });
        if (prior) { if (prior.policyId !== v!.policyId || prior.policyVersionId !== v!.id || prior.assignmentId !== a.id) fail("Admission already has a different immutable incentive"); id = prior.id; }
        else if (p.rule.type === "MONTHLY_CUMULATIVE") {
          const calc = await monthlyRecognition(db,{stage:"calculate",rule:p.rule,versionId:v!.id,jobVersionId:a.versionId,currency:p.currency,companyId:b.company.id,productId:b.product.id,
            personId:a.profile.personId,admissionId:c.admissionId,verifiedAt:proof.admission.verifiedAt!,
            requireScope:async divisionId => {await requireScope(b,divisionId,"nicejobs.finance.calculate");await requireScope(b,divisionId,"nicejobs.finance.reconcile");}});
          if (calc.openCorrection) fail("Complete the pending monthly correction before calculating another credit");
          if (calc.differenceMinor < 0n) fail("The recognized balance exceeds current entitlement. An independently approved reversal or adjustment is required.");
          if (!calc.differenceMinor && calc.uncovered) fail("The verified admission exceeds the published monthly table. Existing recognized earnings are preserved pending an additional published rate.");
          if (!calc.differenceMinor) fail("There is no additional monthly entitlement. Review any prior adjustments before recording another credit.");
          id = (await db.niceJobsIncentiveEarning.create({data:{assignmentId:a.id,policyId:v!.policyId,policyVersionId:v!.id,
            admissionId:c.admissionId,periodStart:proof.admission.verifiedAt!,periodEnd:new Date(proof.admission.verifiedAt!.getTime()+1),currency:p.currency,
            amountMinor:calc.differenceMinor,eligibility:"ELIGIBLE",creatorUserId:userId,calculation:JSON.stringify({
              source:"VERIFIED_ADMISSION",admissionId:c.admissionId,policyVersionId:v!.id,policyHash:hash(p),rule:p.rule,sequence:calc.count,
              accountingMonth:calc.month,accountingTimezone:calc.timezone,scopedVersions:calc.policyVersionIds,
              cumulativeMinor:calc.totalMinor.toString(),previousRecognizedMinor:calc.priorMinor.toString(),amountMinor:calc.differenceMinor.toString(),
              verifiedPaymentMinor:proof.net.toString(),qualifyingPaymentMinor:proof.qualifyingPaymentMinor,evidenceEventIds:proof.events.map(e=>e.id),calculatedAt:now().toISOString()
            })}})).id;
        }
        else {
          const first = await db.niceJobsIncentiveVersion.findFirstOrThrow({ where: { policyId: v!.policyId, status: { in: ["PUBLISHED", "ARCHIVED"] }, publishedAt: { not: null } }, orderBy: { effectiveAt: "asc" }, select: { effectiveAt: true } });
          const sequence = await qualifyingAdmissions(db, {
            companyId: b.company.id, referral: { assignmentId: a.id }, verifiedAt: { gte: first.effectiveAt },
            OR: [{ verifiedAt: { lt: proof.admission.verifiedAt! } }, { verifiedAt: proof.admission.verifiedAt!, id: { lte: c.admissionId } }]
          }, p.currency);
          if (sequence < 1 || sequence > 1_000_000) fail("Qualifying admission sequence is unavailable");
          const amount = BigInt(admissionAmount(p.rule, sequence, p.rounding));
          boundedMoney(amount);
          if (amount <= 0n) fail("A positive configured admission incentive is required");
          const start = proof.admission.verifiedAt!, end = new Date(start.getTime() + 1);
          id = (await db.niceJobsIncentiveEarning.create({ data: { assignmentId: a.id, policyId: v!.policyId, policyVersionId: v!.id, admissionId: c.admissionId, periodStart: start, periodEnd: end, currency: v!.currency, amountMinor: amount, eligibility: "ELIGIBLE", calculation: JSON.stringify({ source: "VERIFIED_ADMISSION", admissionId: c.admissionId, policyVersionId: v!.id, policyHash: hash(p), rule: p.rule, sequence, verifiedPaymentMinor: proof.net.toString(), qualifyingPaymentMinor: proof.qualifyingPaymentMinor, evidenceEventIds: proof.events.map(e => e.id), amountMinor: amount.toString(), calculatedAt: now().toISOString() }), creatorUserId: userId } })).id;
        }
      } else if (c.operation === "MONTHLY_RECONCILE") {
        const {source,p,calc}=await recalculateCycle(db,b,c.earningId);
        if (!p.settlement.allowAdjustments || !p.adjustmentControlPointId) fail("The published plan needs an approved correction workflow");
        const open=calc.openCorrection;
        const same=open && (open.direction==="CREDIT" ? open.amountMinor : -open.amountMinor)===calc.differenceMinor;
        if (open && !same) await db.niceJobsWalletAdjustment.update({where:{id:open.id,revision:open.revision},
          data:{status:"SUPERSEDED",revision:{increment:1}}});
        if (open && same) id=open.id;
        else if (calc.differenceMinor) {
          const w=await db.niceJobsWallet.findUniqueOrThrow({where:{assignmentId_currency:{assignmentId:source.assignmentId,currency:source.currency}}});
          walletId=w.id;
          id=(await db.niceJobsWalletAdjustment.create({data:{walletId:w.id,policyVersionId:source.policyVersionId,
            direction:calc.differenceMinor>0n?"CREDIT":"DEBIT",amountMinor:calc.differenceMinor>0n?calc.differenceMinor:-calc.differenceMinor,
            reason:c.reason,description:calc.label+source.id,creatorUserId:userId}})).id;
        }
      } else if (c.operation === "EARNING_SUBMIT") {
        if (earning!.status !== "CALCULATED" || earning!.eligibility !== "ELIGIBLE" || !earning!.amountMinor || earning!.amountMinor <= 0n) fail("Positive eligible calculation required");
        const p = incentivePolicy.parse(JSON.parse(earning!.policyVersion.definition));
        if (earning!.admissionId) { await db.niceJobsAdmission.update({ where: { id: earning!.admissionId }, data: { writeSequence: { increment: 1 } }, select: { id: true } }); await admissionProof(db, b, earning!.admissionId, p); }
        else await sourceProof(db, b, earning!.snapshotId!, p);
        const r = await approval(db, b, "NICE_JOBS_EARNING", id, p.approvalControlPointId, c.idempotencyKey, c.reason);
        await db.niceJobsIncentiveEarning.update({ where: { id, revision: c.revision }, data: { requestId: r.id, status: "UNDER_REVIEW", revision: { increment: 1 } } }); await operations.submitRequest(userId, r.id, db);
      } else if (c.operation === "EARNING_REPRICE") {
        if (!earning!.admissionId || !["CALCULATED", "APPROVED", "VOIDED"].includes(earning!.status)) fail("Choose an unposted admission calculation outside active review");
        const policy = incentivePolicy.parse(JSON.parse(earning!.policyVersion.definition));
        const proof = await admissionProof(db, b, earning!.admissionId, policy);
        const calc = await monthlyPosting(db, b, policy, earning!.policyVersionId, proof);
        if (calc.openCorrection || calc.differenceMinor <= 0n) fail("Complete pending reconciliation and check the current published entitlement");
        if (earning!.amountMinor === calc.differenceMinor && earning!.status !== "VOIDED") fail("The existing calculation matches the current posted balance");
        const frozen = JSON.parse(earning!.calculation);
        const changes = Array.isArray(frozen.revisions) ? frozen.revisions : [];
        await db.niceJobsIncentiveEarning.update({ where: { id, revision: c.revision }, data: {
          amountMinor: calc.differenceMinor, status: "CALCULATED", revision: { increment: 1 }, requestId: null,
          calculation: JSON.stringify({ ...frozen, sequence: calc.count, previousRecognizedMinor: calc.priorMinor.toString(),
            cumulativeMinor: calc.totalMinor.toString(), amountMinor: calc.differenceMinor.toString(), calculatedAt: now().toISOString(),
            verifiedPaymentMinor: proof.net.toString(), evidenceEventIds: proof.events.map(e => e.id),
            revisions: [...changes, { amountMinor: earning!.amountMinor?.toString(), revision: c.revision, requestId: earning!.requestId,
              calculatedAt: frozen.calculatedAt, reason: c.reason, actorUserId: userId }] })
        } });
      } else if (c.operation === "EARNING_POST") {
        if (earning!.status !== "APPROVED" || !earning!.amountMinor || earning!.amountMinor <= 0n) fail("Unposted approved earning required");
        const p = incentivePolicy.parse(JSON.parse(earning!.policyVersion.definition));
        if (earning!.admissionId) {
          await db.niceJobsAdmission.update({ where: { id: earning!.admissionId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
          const proof = await admissionProof(db, b, earning!.admissionId, p);
          if (p.rule.type === "MONTHLY_CUMULATIVE") {
            const calc = await monthlyPosting(db, b, p, earning!.policyVersionId, proof);
            if (calc.openCorrection || calc.differenceMinor !== earning!.amountMinor) fail("The monthly entitlement changed. Post earlier approved credits or reprice this earning and obtain a new approval.");
          }
        }
        else await sourceProof(db, b, earning!.snapshotId!, p);
        const w = await db.niceJobsWallet.findUnique({ where: { assignmentId_currency: { assignmentId: earning!.assignmentId, currency: earning!.currency } } }); if (!w) fail("Open the employee currency wallet first"); walletId = w.id;
        await post(db, b, w.id, { type: "CREDIT", amountMinor: earning!.amountMinor, earningId: id, reference, description: "Approved incentive" });
        await db.niceJobsIncentiveEarning.update({ where: { id, revision: c.revision }, data: { status: "POSTED", revision: { increment: 1 } } });
      } else if (c.operation === "EARNING_VOID") {
        if (earning!.status !== "CALCULATED") fail("Only an unsubmitted calculation may be voided");
        await db.niceJobsIncentiveEarning.update({ where: { id, revision: c.revision }, data: { status: "VOIDED", revision: { increment: 1 } } });
      } else if (c.operation === "JOB_BONUS_CREATE") {
        const wallet = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: c.walletId } });
        const policy = await applicable(db, v!, wallet.assignmentId, now());
        if (wallet.status !== "OPEN" || wallet.currency !== "INR" || policy.currency !== wallet.currency || v!.status !== "PUBLISHED")
          fail("Choose an open INR wallet and a published INR policy for this job.");
        const bonus = await assignmentJobBonus(db, wallet.assignmentId);
        if (!bonus) fail("This assignment does not have a listed job bonus.");
        if (await currentJobBonus(db, wallet.id))
          fail("This job bonus has already been requested.");
        const row = await db.niceJobsWalletAdjustment.create({ data: { walletId: wallet.id, policyVersionId: v!.id,
          jobBonus: true, direction: "CREDIT", amountMinor: BigInt(toMinor(bonus.amountINR, "INR")), reason: c.reason,
          description: "Job bonus · " + bonus.title + " · " + bonus.condition, creatorUserId: userId } });
        id = row.id;
        await submitAdjustment(db, b, id, row.revision, policy, c.idempotencyKey, c.reason);
      } else if (c.operation === "ADJUSTMENT_CREATE" || c.operation === "REVERSAL_CREATE") {
        const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId! } }), p = await applicable(db, v!, w.assignmentId);
        if (!p.settlement.allowAdjustments || !p.adjustmentControlPointId || p.currency !== w.currency) fail("Approved adjustment policy is not configured for this wallet");
        if (original && (original.type === "SETTLEMENT" || original.type === "REVERSAL" || await db.niceJobsWalletLedger.count({ where: { reversesId: original.id } }) || await db.niceJobsSettlementLine.count({ where: { activeLedgerId: original.id } }))) fail("Reserved, paid-boundary or reversed entries cannot be reversed");
        if (c.operation==="ADJUSTMENT_CREATE" && c.description.startsWith("Monthly cumulative correction [")) fail("Use the monthly reconciliation action for a source-linked correction");
        const amountMinor = c.operation === "REVERSAL_CREATE" ? original!.amountMinor < 0n ? -original!.amountMinor : original!.amountMinor : BigInt(c.amountMinor), direction = c.operation === "REVERSAL_CREATE" ? original!.amountMinor > 0n ? "DEBIT" : "CREDIT" : c.direction;
        id = (await db.niceJobsWalletAdjustment.create({ data: { walletId: w.id, policyVersionId: v!.id, direction, amountMinor, reason: c.reason, description: c.operation === "REVERSAL_CREATE" ? "Reversal of " + original!.id : c.description, privateNote: "privateNote" in c ? c.privateNote : undefined, creatorUserId: userId } })).id;
        if (original) await db.niceJobsWalletReversalProposal.create({ data: { adjustmentId: id, ledgerId: original.id } });
      } else if (c.operation === "ADJUSTMENT_SUBMIT") {
        if (adjustment!.status !== "DRAFT") fail("Draft adjustment required");
        await submitAdjustment(db, b, id, c.revision, incentivePolicy.parse(JSON.parse(adjustment!.policyVersion.definition)), c.idempotencyKey, c.reason);
      } else if (c.operation === "ADJUSTMENT_POST") {
        if (adjustment!.status !== "APPROVED") fail("Unposted approved adjustment required"); walletId = adjustment!.walletId;
        const monthlySource=adjustment!.description.match(/^Monthly cumulative correction \[([a-f0-9]{64})\] (.+)$/);
        if (monthlySource) {
          const {source,calc}=await recalculateCycle(db,b,monthlySource[2]);
          const delta=adjustment!.direction==="CREDIT" ? adjustment!.amountMinor : -adjustment!.amountMinor;
          if (source.policyVersionId!==adjustment!.policyVersionId || calc.label+source.id!==adjustment!.description || calc.differenceMinor!==delta || calc.openCorrection?.id!==adjustment!.id)
            fail("The source earnings changed. The approved correction no longer matches this cycle.");
        }
        const original = adjustment!.reversalProposal?.ledger;
        if (original && (await db.niceJobsSettlementLine.count({ where: { activeLedgerId: original.id } }) || await db.niceJobsWalletLedger.count({ where: { reversesId: original.id } }))) fail("Original entry is reserved or reversed");
        await post(db, b, walletId, { type: original ? "REVERSAL" : "ADJUSTMENT", amountMinor: original ? -original.amountMinor : adjustment!.direction === "CREDIT" ? adjustment!.amountMinor : -adjustment!.amountMinor, adjustmentId: id, reversesId: original?.id, reference, description: adjustment!.description });
        await db.niceJobsWalletAdjustment.update({ where: { id, revision: c.revision }, data: { status: "POSTED", revision: { increment: 1 } } });
      } else if (c.operation === "SETTLEMENT_CREATE") {
        if (v!.status !== "PUBLISHED" || c.from >= c.until || new Date(c.until) > now() || new Date(c.from) < v!.effectiveAt || v!.expiresAt && new Date(c.until) > v!.expiresAt || Date.parse(c.until) - Date.parse(c.from) > 366 * 86400000) fail("Closed bounded published-policy settlement period required");
        if (await db.niceJobsSettlementPeriod.count({ where: { policyId: v!.policyId, status: { notIn: ["CANCELLED", "REJECTED"] }, from: { lt: new Date(c.until) }, until: { gt: new Date(c.from) } } })) fail("Settlement periods cannot overlap");
        id = (await db.niceJobsSettlementPeriod.create({ data: { policyId: v!.policyId, policyVersionId: v!.id, from: new Date(c.from), until: new Date(c.until), currency: v!.currency, creatorUserId: userId } })).id;
      } else if (c.operation === "STATEMENT_GENERATE") {
        if (period!.status !== "OPEN") fail("Open settlement period required");
        await target(db, b, "NICE_JOBS_WALLET", c.walletId, "nicejobs.finance.settlement.create");
        const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: c.walletId } }), p = await applicable(db, period!.policyVersion, w.assignmentId);
        if (w.currency !== period!.currency || await db.niceJobsSettlementStatement.count({ where: { periodId: period!.id } }) >= 100) fail("Settlement currency or statement bound exceeded");
        const lines = await db.niceJobsWalletLedger.findMany({ where: { walletId: w.id, type: { not: "SETTLEMENT" }, lines: { none: { activeLedgerId: { not: null } } }, createdAt: { gte: period!.from, lt: period!.until }, OR: [{ trackerParticipantId: { not: null } }, { earning: { policyId: period!.policyId } }, { adjustment: { policyVersion: { policyId: period!.policyId } } }] }, orderBy: { id: "asc" }, take: 251 });
        if (lines.length > 250) fail("Statement exceeds 250 lines; narrow the settlement window");
        const amount = boundedMoney(lines.reduce((sum, l) => sum + l.amountMinor, 0n));
        if (amount <= 0n || amount < BigInt(p.settlement.minimumMinor) || amount > BigInt((await balance(db, w.id)).availableMinor)) fail("No eligible positive unreserved funds meet the configured settlement minimum");
        const s = await db.niceJobsSettlementStatement.create({ data: { periodId: period!.id, walletId: w.id, currency: w.currency, amountMinor: amount, snapshot: JSON.stringify({ policyVersionId: period!.policyVersionId, from: period!.from.toISOString(), until: period!.until.toISOString(), totalMinor: amount.toString(), currency: w.currency, lines: lines.map(l => ({ ledgerId: l.id, amountMinor: l.amountMinor.toString(), type: l.type })) }), lines: { create: lines.map(l => ({ ledgerId: l.id, activeLedgerId: l.id, amountMinor: l.amountMinor })) } } });
        id = s.id; await db.niceJobsSettlementPeriod.update({ where: { id: period!.id, revision: c.revision }, data: { revision: { increment: 1 } } });
      } else if (c.operation === "SETTLEMENT_SUBMIT") {
        if (period!.status !== "OPEN" || !await db.niceJobsSettlementStatement.count({ where: { periodId: id, status: "REVIEW" } })) fail("Open nonempty settlement required");
        const p = incentivePolicy.parse(JSON.parse(period!.policyVersion.definition)), r = await approval(db, b, "NICE_JOBS_SETTLEMENT", id, p.settlementControlPointId, c.idempotencyKey, c.reason);
        await db.niceJobsSettlementPeriod.update({ where: { id, revision: c.revision }, data: { status: "REVIEW", requestId: r.id, revision: { increment: 1 } } }); await operations.submitRequest(userId, r.id, db);
      } else if (c.operation === "SETTLEMENT_POST") {
        if (period!.status !== "APPROVAL_GRANTED") fail("Human-approved unposted settlement required");
        const statements = await db.niceJobsSettlementStatement.findMany({ where: { periodId: id, status: "REVIEW" }, take: 101 });
        if (!statements.length || statements.length > 100) fail("Settlement statement bound exceeded");
        for (const s of statements) {
          await target(db, b, "NICE_JOBS_STATEMENT", s.id, "nicejobs.finance.settlement.create");
          // This statement's reservation is consumed in the same transaction as its debit.
          await db.niceJobsSettlementStatement.update({ where: { id: s.id }, data: { status: "APPROVED" } });
          await post(db, b, s.walletId, { type: "SETTLEMENT", amountMinor: -s.amountMinor, statementId: s.id, reference: reference + ":" + s.id, description: "Approved settlement reserved for payout; not transferred" });
          await announce(db, b, s.walletId, reference + ":" + s.id);
        }
        await db.niceJobsSettlementPeriod.update({ where: { id, revision: c.revision }, data: { status: "APPROVED", approvedAt: now(), revision: { increment: 1 } } });
      } else if (c.operation === "SETTLEMENT_CANCEL") {
        if (!["OPEN", "REVIEW", "REJECTED"].includes(period!.status)) fail("Approved settlements cannot be cancelled");
        if (period!.requestId && period!.status === "REVIEW") await operations.cancelRequest(userId, period!.requestId, db);
        await db.niceJobsSettlementLine.updateMany({ where: { statement: { periodId: id } }, data: { activeLedgerId: null } });
        await db.niceJobsSettlementStatement.updateMany({ where: { periodId: id }, data: { status: "VOIDED" } });
        if (period!.status !== "REVIEW") await db.niceJobsSettlementPeriod.update({ where: { id, revision: c.revision }, data: { status: "CANCELLED", revision: { increment: 1 } } });
      } else if (c.operation === "SETTLEMENT_CLOSE") {
        if (period!.status !== "APPROVED") fail("Approved settlement required; closing does not confirm payment");
        await db.niceJobsSettlementPeriod.update({ where: { id, revision: c.revision }, data: { status: "CLOSED", closedAt: now(), revision: { increment: 1 } } });
      } else if (c.operation === "DECIDE") await operations.decide(userId, { approvalId: c.approvalId, decision: c.decision, comment: c.reason }, db);
      else if (c.operation === "PAYOUT_REQUEST") {
        if (statement!.status !== "APPROVED" || !statement!.debit || !["APPROVED", "CLOSED"].includes(statement!.period.status)) fail("Approved posted settlement statement required");
        const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: statement!.walletId } });
        if (w.currency !== statement!.currency || statement!.debit.amountMinor !== -statement!.amountMinor) fail("Settlement reconciliation failed");
        const existing = await db.niceJobsPayoutIntent.findUnique({ where: { statementId: statement!.id } });
        id = existing?.id ?? (await db.niceJobsPayoutIntent.create({ data: { statementId: statement!.id, amountMinor: statement!.amountMinor, currency: statement!.currency, reference, creatorUserId: userId } })).id;
        await recordException(db, b, scope, "PROVIDER_NOT_CONFIGURED", "Internal payout intent is waiting for a configured provider. No payment is confirmed.", "finance-payout-exception:" + id, statement!.walletId);
      } else if (c.operation === "VERIFY_PAYOUT") {
        const intent = await db.niceJobsPayoutIntent.findUniqueOrThrow({ where: { statementId: statement!.id }, include: { creator: { select: { personId: true } }, receipt: true } });
        const resource = await financialResource(db, "NICE_JOBS_PAYOUT", intent.id);
        if (!b.personId || b.personId === resource.personId || b.personId === intent.creator.personId) throw new AccessError("An independent finance reviewer must verify payment evidence.");
        if (statement!.status !== "APPROVED" || !statement!.debit || statement!.debit.amountMinor !== -intent.amountMinor || statement!.amountMinor !== intent.amountMinor ||
          statement!.currency !== intent.currency || BigInt(c.amountMinor) !== intent.amountMinor || c.currency !== intent.currency) fail("The bank evidence must match the approved settlement amount and currency.");
        if (intent.receipt) fail("Payment has already been verified for this statement.");
        walletId = statement!.walletId;
        id = (await db.niceJobsPaymentReceipt.create({ data: { intentId: intent.id, transferReference: c.transferReference.toUpperCase(), evidence: c.reason, verifiedByUserId: userId } })).id;
      } else if (c.operation === "RECONCILE") {
        const result = await reconciliation(db, c.walletId); id = c.walletId;
        if (result.exceptions.length) { outcome = "FAILURE"; await recordException(db, b, scope, "RECONCILIATION_FAILED", result.exceptions.join("; "), reference, c.walletId); }
      } else fail("Unsupported financial operation");
      await operationalEvent(db, { actorUserId: userId, organizationId: scope, action: "nicejobs.finance." + c.operation.toLowerCase(), entityType: "NiceJobsFinance", entityId: id, result: outcome, reference, metadata: { fingerprint, operation: c.operation, outcome } });
      if (walletId && ["EARNING_POST", "ADJUSTMENT_POST", "VERIFY_PAYOUT"].includes(c.operation)) await announce(db, b, walletId, reference);
      return { id, status: outcome };
    }, { timeout: 30000 });
  }
  async function reconciliation(db: DB, walletId: string) {
    const w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId }, include: { assignment: { select: { profile: { select: { personId: true } } } } } }), exceptions: string[] = [];
    const admissionCredits = await db.niceJobsIncentiveEarning.findMany({ where: { assignmentId: w.assignmentId, currency: w.currency, status: "POSTED", admissionId: { not: null } }, select: { admissionId: true, calculation: true }, take: 1001 });
    if (admissionCredits.length > 1000) exceptions.push("Admission credit review exceeds the bounded reconciliation window");
    else for (const credit of admissionCredits) {
      const admissionId = credit.admissionId!;
      const current = await db.niceJobsSourceEvent.findMany({ where: { admissionId, status: "VERIFIED", eventType: { in: ["PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "ADMISSION_CANCELLED"] } }, select: { eventType: true, amountMinor: true, currency: true } });
      let threshold: bigint;
      try { threshold = BigInt(z.object({ qualifyingPaymentMinor: z.string().regex(/^[1-9]\d{0,12}$/) }).passthrough().parse(JSON.parse(credit.calculation)).qualifyingPaymentMinor); }
      catch { exceptions.push("Admission credit has no frozen qualifying payment rule"); continue; }
      const net = current.filter(e => e.currency === w.currency).reduce((sum, e) => sum + (e.eventType === "PAYMENT_RECEIVED" ? e.amountMinor ?? 0n : e.eventType === "PAYMENT_REFUNDED" ? -(e.amountMinor ?? 0n) : 0n), 0n);
      if (net < threshold || current.some(e => e.eventType === "ADMISSION_CANCELLED")) exceptions.push("Posted admission credit needs authorized refund or cancellation review");
    }
    const currencyMismatch = await db.niceJobsWalletLedger.count({ where: { walletId, OR: [{ currency: { not: w.currency } }, { status: { not: "POSTED" } }, { amountMinor: 0n }] } });
    const missingCredits = await db.niceJobsIncentiveEarning.count({ where: { assignmentId: w.assignmentId, currency: w.currency, status: "POSTED", ledger: null } });
    const missingAdjustments = await db.niceJobsWalletAdjustment.count({ where: { walletId, status: "POSTED", ledger: null } });
    const missingDebits = await db.niceJobsSettlementStatement.count({ where: { walletId, status: "APPROVED", debit: null } });
    const entries = await db.niceJobsWalletLedger.findMany({ where: { walletId }, include: { trackerParticipant: { select: { status: true, owner: { select: { personId: true } } } }, earning: true, adjustment: true, statement: true, reverses: true } });
    const mismatch = entries.some(l => {
      const e = l.earning, a = l.adjustment, s = l.statement;
      if (l.trackerParticipant) return l.type !== "CREDIT" || l.trackerParticipant.status !== "ENROLLED" ||
        l.trackerParticipant.owner.personId !== w.assignment.profile.personId || l.currency !== "INR" || l.amountMinor <= 0n;
      if (l.type === "CREDIT") return !e || e.status !== "POSTED" || e.amountMinor !== l.amountMinor || e.assignmentId !== w.assignmentId || e.currency !== l.currency;
      if (l.type === "SETTLEMENT") return !s || s.status !== "APPROVED" || s.walletId !== walletId || -s.amountMinor !== l.amountMinor || s.currency !== l.currency;
      if (l.type === "REVERSAL" && (!l.reverses || l.reverses.walletId !== walletId || -l.reverses.amountMinor !== l.amountMinor)) return true;
      if (l.type === "ADJUSTMENT" || l.type === "REVERSAL") return !a || a.status !== "POSTED" || a.walletId !== walletId || (a.direction === "CREDIT" ? a.amountMinor : -a.amountMinor) !== l.amountMinor;
      return false;
    });
    const statements = await db.niceJobsSettlementStatement.findMany({ where: { walletId }, include: { lines: { select: { amountMinor: true } }, payout: true } });
    const statementMismatch = statements.some(s => s.status !== "VOIDED" && (s.currency !== w.currency || s.amountMinor !== s.lines.reduce((total, line) => total + line.amountMinor, 0n)));
    const payoutMismatch = statements.some(s => s.payout && (s.payout.status !== "PROVIDER_NOT_CONFIGURED" || s.payout.providerReference !== null || s.payout.amountMinor !== s.amountMinor || s.payout.currency !== s.currency || s.status !== "APPROVED"));
    if (currencyMismatch) exceptions.push("Invalid posted entries"); if (missingCredits) exceptions.push("Posted earning without credit"); if (missingAdjustments) exceptions.push("Posted adjustment without entry"); if (missingDebits) exceptions.push("Approved statement without debit");
    if (mismatch) exceptions.push("Ledger source amount or state mismatch"); if (statementMismatch) exceptions.push("Settlement line reconciliation mismatch"); if (payoutMismatch) exceptions.push("Payout boundary mismatch");
    const totals = await balance(db, walletId); if (BigInt(totals.availableMinor) < 0n) exceptions.push("Negative available funds");
    return { walletId, ...totals, status: exceptions.length ? "FAILED" : "RECONCILED", exceptions, asOf: now() };
  }
  function currentJobBonus(db: DB, walletId: string) {
    return db.niceJobsWalletAdjustment.findFirst({
      where: { walletId, jobBonus: true, status: { notIn: ["REJECTED", "CANCELLED", "EXPIRED"] } }, select: { status: true },
    });
  }
  async function walletBonus(db: DB, wallet: { id: string; assignmentId: string; currency: string; status: string }) {
    if (wallet.currency !== "INR" || wallet.status !== "OPEN") return null;
    const bonus = await assignmentJobBonus(db, wallet.assignmentId);
    if (!bonus) return null;
    const award = await currentJobBonus(db, wallet.id);
    const at = now();
    const approvedPolicies = award ? [] : await db.niceJobsIncentivePolicy.findMany({
      where: { jobVersionId: bonus.versionId, divisionId: bonus.divisionId },
      select: { name: true, versions: { where: { publishedAt: { not: null }, effectiveAt: { lte: at } },
        orderBy: { number: "desc" }, take: 1, select: { id: true, number: true, status: true, currency: true, expiresAt: true, definition: true } } },
      orderBy: { name: "asc" },
    });
    const policies = approvedPolicies.flatMap(({ name, versions: [version] }) => {
      if (!version || version.status !== "PUBLISHED" || version.currency !== wallet.currency || (version.expiresAt && version.expiresAt <= at)) return [];
      const policy = incentivePolicy.parse(JSON.parse(version.definition));
      return policy.adjustmentControlPointId && policy.settlement.allowAdjustments ? [{ id: version.id, name: name + " / v" + version.number }] : [];
    });
    return { ...bonus, status: award?.status, policies };
  }
  async function wallet(userId: string, walletId: string, raw: unknown = {}, constraint?: AgentConstraint) {
    const q = financeQuery.parse(raw);
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint), t = await financialRead(db, b.ctx, "NICE_JOBS_WALLET", walletId, !q.management), w = await db.niceJobsWallet.findUniqueOrThrow({ where: { id: walletId } });
      if (q.companyId && q.companyId !== t.companyId || q.divisionId && q.divisionId !== t.organizationId || q.assignmentId && q.assignmentId !== w.assignmentId) throw new AccessError("Wallet scope mismatch");
      if (q.status && q.status !== w.status) fail("Wallet does not match the selected status");
      const period = q.month ? {gte:dayBounds(q.month+"-01",b.reportingTimezone).start,lt:dayBounds(followingCalendarMonth(q.month)+"-01",b.reportingTimezone).start} : undefined;
      const ledger = await db.niceJobsWalletLedger.findMany({ where: { walletId, ...(q.entryId ? {id:q.entryId} : q.after ? { id: { gt: q.after } } : {}), ...(period ? {createdAt:period} : {}), ...(q.ledgerType ? { type: q.ledgerType } : {}), ...(q.search ? { description: { contains: q.search } } : {}), ...(q.policyVersionId ? { OR: [{ earning: { policyVersionId: q.policyVersionId } }, { adjustment: { policyVersionId: q.policyVersionId } }, { statement: { period: { policyVersionId: q.policyVersionId } } }] } : {}) }, select: { id: true, type: true, status: true, amountMinor: true, currency: true, description: true, trackerParticipantId: true, earningId: true, adjustmentId: true, statementId: true, reversesId: true, createdAt: true, earning: { select: { policyVersion: { select: { id: true, number: true, policy: { select: { name: true } } } } } }, adjustment: { select: { policyVersion: { select: { id: true, number: true, policy: { select: { name: true } } } } } }, statement: { select: { period: { select: { policyVersion: { select: { id: true, number: true, policy: { select: { name: true } } } } } } } } }, orderBy: { id: "asc" }, take: q.limit + 1 });
      const canAward = q.management && b.ctx.organizationIds("nicejobs.finance.wallet.adjust").includes(t.organizationId)
        && b.ctx.organizationIds("nicejobs.finance.policy.read").includes(t.organizationId);
      const jobBonus = canAward ? await walletBonus(db, w) : null;
      return { jobBonus, id: w.id, assignmentId: w.assignmentId, currency: w.currency, status: w.status, ...await balance(db, w.id), ledger: ledger.slice(0, q.limit).map(l => ({ ...l, amountMinor: l.amountMinor.toString() })), nextCursor: ledger.length > q.limit ? ledger[q.limit - 1].id : null, companyId: b.company.id, divisionId: t.organizationId, canReconcile: b.ctx.organizationIds("nicejobs.finance.reconcile").includes(t.organizationId), canAdjust: b.ctx.organizationIds("nicejobs.finance.wallet.adjust").includes(t.organizationId), canReverse: b.ctx.organizationIds("nicejobs.finance.wallet.reverse").includes(t.organizationId), canPrivate: b.ctx.organizationIds("nicejobs.finance.private").includes(t.organizationId), provider: "NOT_CONFIGURED", asOf: now() };
    });
  }
  async function liabilityWallets(userId: string, q: z.infer<typeof walletListQuery>, constraint?: AgentConstraint) {
    if (!q.management) throw new AccessError("The incentive liability view requires management access");
    if (q.approvedPayoutsAt || q.policyVersionId || q.entryId || q.month || q.ledgerType) fail("These filters do not apply to incentive liabilities");
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint);
      if (q.companyId && q.companyId !== b.company.id) throw new AccessError("Financial company unavailable");
      const divisionIds = managementDivisionIds(b.ctx, b.company.id, q.divisionId, ...dashboardLiabilityPermissions);
      if (!divisionIds.length) throw new AccessError("Financial workspace not authorized");
      const scope = { companyId: b.company.id, productId: b.product.id, divisionIds, opportunity: q.opportunity };
      const page = await readLiabilityWalletPage(db, scope, {
        after: q.after, search: q.search, assignmentId: q.assignmentId, status: q.status, limit: q.limit + 1,
      });
      const visible = page.slice(0, q.limit);
      const wallets = await db.niceJobsWallet.findMany({
        where: { id: { in: visible.map(row => row.walletId) } },
        select: { id: true, currency: true, assignment: { select: { profile: { select: { person: { select: { displayName: true } } } }, division: { select: { name: true } } } } },
      });
      const details = new Map(wallets.map(wallet => [wallet.id, wallet]));
      const records = visible.map(({ walletId, outstandingMinor }) => {
        const wallet = details.get(walletId);
        if (!wallet) throw new AccessError("Contributing wallet unavailable");
        return { id: wallet.id, currency: wallet.currency, outstandingMinor, employee: wallet.assignment.profile.person.displayName, division: wallet.assignment.division.name };
      });
      return { records, nextCursor: page.length > q.limit ? visible[q.limit - 1].walletId : null, companyId: b.company.id, asOf: now() };
    });
  }
  function list(userId: string, raw: { incentiveLiabilities: "1"; [key: string]: unknown }, constraint?: AgentConstraint): ReturnType<typeof liabilityWallets>;
  function list(userId: string, raw?: unknown, constraint?: AgentConstraint): ReturnType<typeof walletBalances>;
  async function list(userId: string, raw: unknown = {}, constraint?: AgentConstraint) {
    const q = walletListQuery.parse(raw);
    return q.incentiveLiabilities ? liabilityWallets(userId, q, constraint) : walletBalances(userId, q, constraint);
  }
  async function walletBalances(userId: string, q: z.infer<typeof financeQuery>, constraint?: AgentConstraint) {
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint);
      if (q.companyId && q.companyId !== b.company.id) throw new AccessError("Financial company unavailable");
      const scopes = b.ctx.organizationIds(q.management ? "nicejobs.finance.wallet.read" : "nicejobs.finance.self.read").filter(id => !q.divisionId || id === q.divisionId);
      const ids = q.management ? scopes.filter(id => b.ctx.organizationIds("person.read").includes(id) && b.ctx.organizationIds("nicejobs.workspace.read").includes(id)) : scopes;
      if (!ids.length) throw new AccessError("Financial workspace not authorized");
      const rows = await db.niceJobsWallet.findMany({ where: { assignment: { profile: { companyId: b.company.id, ...(!q.management ? { personId: b.personId } : {}), person: { displayName: { contains: q.search } } }, version: { template: { productId: b.product.id } }, divisionId: { in: ids }, ...(q.assignmentId ? { id: q.assignmentId } : {}), ...(q.policyVersionId ? { incentiveEarnings: { some: { policyVersionId: q.policyVersionId } } } : {}) }, ...(q.after ? { id: { gt: q.after } } : {}), ...(q.status ? { status: q.status } : {}) }, include: { assignment: { include: { profile: { include: { person: true } }, division: true } } }, orderBy: { id: "asc" }, take: q.limit + 1 });
      const window = rows.slice(0, q.limit), walletIds = window.map(w => w.id);
      const posted = await db.niceJobsWalletLedger.groupBy({ by: ["walletId"], where: { walletId: { in: walletIds } }, _sum: { amountMinor: true } });
      const reserved = await db.niceJobsSettlementStatement.groupBy({ by: ["walletId"], where: { walletId: { in: walletIds }, status: "REVIEW", period: { status: { in: ["OPEN", "REVIEW", "APPROVAL_GRANTED"] } } }, _sum: { amountMinor: true } });
      // Lifetime paid totals can exceed JavaScript's safe integer range even when every wallet balance is small.
      const settlements = z.array(z.object({ walletId: z.string(), paidMinor: z.string(), unpaidMinor: z.string() })).parse(
        walletIds.length ? await db.$queryRaw`
          SELECT s."walletId",
            coalesce(sum(s."amountMinor") FILTER (WHERE r.id IS NOT NULL),0)::text AS "paidMinor",
            coalesce(sum(s."amountMinor") FILTER (WHERE r.id IS NULL),0)::text AS "unpaidMinor"
          FROM "NiceJobsSettlementStatement" s
          LEFT JOIN "NiceJobsPayoutIntent" i ON i."statementId" = s.id
          LEFT JOIN "NiceJobsPaymentReceipt" r ON r."intentId" = i.id
          WHERE s.status = 'APPROVED' AND s."walletId" IN (${Prisma.join(walletIds)}) GROUP BY s."walletId"` : [],
      );
      const pending = await db.niceJobsIncentiveEarning.groupBy({ by: ["assignmentId", "currency", "status"], where: { OR: window.map(w => ({ assignmentId: w.assignmentId, currency: w.currency })), eligibility: "ELIGIBLE", status: { in: ["CALCULATED", "UNDER_REVIEW", "APPROVED"] } }, _sum: { amountMinor: true } });
      const records = window.map(w => {
        const postedMinor = boundedMoney(BigInt(posted.find(p => p.walletId === w.id)?._sum.amountMinor ?? 0n));
        const reservedMinor = boundedMoney(BigInt(reserved.find(p => p.walletId === w.id)?._sum.amountMinor ?? 0n));
        const settled = settlements.find(p => p.walletId === w.id);
        const amounts = pending.filter(p => p.assignmentId === w.assignmentId && p.currency === w.currency);
        const approvedMinor = amounts.find(p => p.status === "APPROVED")?._sum.amountMinor ?? 0n;
        return { paidMinor: settled?.paidMinor ?? "0", approvedMinor: approvedMinor.toString(), id: w.id, assignmentId: w.assignmentId, employee: w.assignment.profile.person.displayName, division: w.assignment.division.name, currency: w.currency, status: w.status, postedMinor: postedMinor.toString(), reservedMinor: reservedMinor.toString(), availableMinor: boundedMoney(postedMinor - reservedMinor).toString(), pendingMinor: boundedMoney(amounts.filter(p => p.status !== "APPROVED").reduce((sum, p) => sum + BigInt(p._sum.amountMinor ?? 0n), 0n)).toString(), reservedForPayoutMinor: boundedMoney(BigInt(settled?.unpaidMinor ?? "0")).toString() };
      });
      return { records, nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, companyId: b.company.id, provider: "NOT_CONFIGURED", asOf: now() };
    });
  }
  async function records(userId: string, kind: typeof financeKinds[number], raw: unknown = {}, constraint?: AgentConstraint) {
    if (!financeKinds.includes(kind)) throw new AccessError("Financial view unavailable");
    const q = financeRecordQuery.parse(raw);
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint);
      if (q.companyId && q.companyId !== b.company.id || !q.management && ["policies", "adjustments", "settlements", "exceptions"].includes(kind)) throw new AccessError("Financial view unavailable");
      const read = kind === "policies" ? "policy.read" : kind === "incentives" ? "incentive.read" : kind === "adjustments" ? "wallet.read" : kind === "payouts" ? "payout.read" : kind === "exceptions" ? "reconcile" : "settlement.read";
      const scopes = b.ctx.organizationIds(q.management ? "nicejobs.finance." + read : "nicejobs.finance.self.read").filter(id => !q.divisionId || id === q.divisionId);
      const ids = q.management && kind !== "policies" ? scopes.filter(id => b.ctx.organizationIds("person.read").includes(id) && b.ctx.organizationIds("nicejobs.workspace.read").includes(id)) : scopes;
      const payoutSnapshot = q.approvedPayoutsAt ? new Date(q.approvedPayoutsAt) : null;
      if (payoutSnapshot && (!q.management || kind !== "payouts")) throw new AccessError("Dashboard payout view unavailable");
      if (q.opportunity && !payoutSnapshot && !q.financeAttention) fail("Select a dashboard queue to filter by opportunity");
      let recordIds = payoutSnapshot ? managementDivisionIds(b.ctx, b.company.id, q.divisionId, ...dashboardPayoutPermissions) : ids;
      if (q.financeAttention) {
        if (!q.management || kind === "policies" || kind === "statements" || (kind === "exceptions") !== (q.financeAttention === "failed")) throw new AccessError("Finance attention queue unavailable");
        if (payoutSnapshot || q.entryId || q.month || q.ledgerType || kind === "settlements" && q.assignmentId || kind === "exceptions" && q.policyVersionId) fail("These filters do not apply to this finance queue");
        recordIds = managementDivisionIds(b.ctx, b.company.id, q.divisionId, ...financeAttentionPermissions(kind));
      }
      if (!recordIds.length) throw new AccessError("Financial view not authorized");
      const pending = q.financeAttention === "pending";
      const cursor = q.after ? { id: { gt: q.after } } : {};
      const status = q.status ? { status: q.status } : {};
      const page = { ...cursor, ...status };
      const template = q.financeAttention || payoutSnapshot
        ? opportunityAssignments(b.company.id, b.product.id, recordIds, q.opportunity).version.template
        : { productId: b.product.id };
      const policyWhere = { companyId: b.company.id, divisionId: { in: recordIds }, jobVersion: { template } };
      const assignmentWhere: Prisma.NiceJobsAssignmentWhereInput = { profile: { companyId: b.company.id, ...(!q.management ? { personId: b.personId } : {}), ...(!q.financeAttention || q.search ? { person: { displayName: { contains: q.search } } } : {}) }, version: { template }, divisionId: { in: recordIds }, ...(q.assignmentId ? { id: q.assignmentId } : {}) };
      const policyVersion = q.policyVersionId ? { policyVersionId: q.policyVersionId } : {};
      const earningWhere = { assignment: assignmentWhere, ...policyVersion, ...status, ...(pending && { AND: [pendingEarningFilter] }) };
      const records: FinanceRecord[] = [], scopeById = new Map<string, string>();
      const add = (scope: string, r: Omit<FinanceRecord, "capabilities">) => { records.push({ ...r, capabilities: q.management ? ["policy.manage", "policy.review", "policy.publish", "calculate", "wallet.open", "wallet.post", "wallet.adjust", "wallet.reverse", "settlement.create", "payout.request", "reconcile", "private"].filter(k => b.ctx.organizationIds("nicejobs.finance." + k).includes(scope)) : [] }); scopeById.set(r.id, scope); };
      if (kind === "policies") for (const v of await db.niceJobsIncentiveVersion.findMany({ where: { ...page, policy: { ...policyWhere, name: { contains: q.search } }, ...(q.policyVersionId ? { id: q.policyVersionId } : {}) }, include: versionInclude, orderBy: { id: "asc" }, take: q.limit + 1 })) add(v.policy.divisionId, { id: v.id, name: v.policy.name + " / v" + v.number, status: v.status, revision: v.revision, currency: v.currency, definition: incentivePolicy.parse(JSON.parse(v.definition)) });
      if (kind === "incentives") for (const e of await db.niceJobsIncentiveEarning.findMany({ where: { ...earningWhere, ...cursor }, include: { assignment: { include: { profile: { include: { person: true } } } }, policy: true }, orderBy: { id: "asc" }, take: q.limit + 1 })) add(e.assignment.divisionId, { id: e.id, name: e.policy.name + (q.management ? " / " + e.assignment.profile.person.displayName : ""), status: e.status, revision: e.revision, currency: e.currency, amountMinor: e.amountMinor?.toString() ?? null, assignmentId: e.assignmentId, versionId: e.policyVersionId, snapshotId: q.management ? e.snapshotId ?? undefined : undefined, admissionId: q.management ? e.admissionId ?? undefined : undefined, requestId: q.management ? e.requestId : undefined, periodStart: e.periodStart, periodEnd: e.periodEnd, detail: q.management ? e.status + "; " + (e.eligibility === "ELIGIBLE" ? "Eligible immutable policy/evidence calculation" : "No payable amount available") : workerEarningState(e.status, e.eligibility === "ELIGIBLE") });
      if (kind === "adjustments") for (const a of await db.niceJobsWalletAdjustment.findMany({ where: { ...page, wallet: { assignment: assignmentWhere }, ...policyVersion, ...(pending && { AND: [pendingAdjustmentFilter] }) }, include: { wallet: { include: { assignment: true } } }, orderBy: { id: "asc" }, take: q.limit + 1 })) add(a.wallet.assignment.divisionId, { id: a.id, name: a.description, status: a.status, revision: a.revision, currency: a.wallet.currency, amountMinor: (a.direction === "DEBIT" ? -a.amountMinor : a.amountMinor).toString(), walletId: a.walletId, versionId: a.policyVersionId, requestId: a.requestId, detail: a.reason, privateNote: b.ctx.organizationIds("nicejobs.finance.private").includes(a.wallet.assignment.divisionId) ? a.privateNote : undefined });
      if (kind === "settlements") for (const p of await db.niceJobsSettlementPeriod.findMany({ where: { ...page, policy: { ...policyWhere, name: { contains: q.search } }, ...policyVersion, ...(pending && { AND: [pendingSettlementFilter] }) }, include: { policy: true }, orderBy: { id: "asc" }, take: q.limit + 1 })) add(p.policy.divisionId, { id: p.id, name: p.policy.name, status: p.status, revision: p.revision, currency: p.currency, versionId: p.policyVersionId, requestId: p.requestId, periodStart: p.from, periodEnd: p.until });
      if (kind === "statements") for (const s of await db.niceJobsSettlementStatement.findMany({ where: { ...page, wallet: { assignment: assignmentWhere }, ...(q.policyVersionId ? { period: { policyVersionId: q.policyVersionId } } : {}) }, include: { wallet: { include: { assignment: true } }, period: true }, orderBy: { id: "asc" }, take: q.limit + 1 })) add(s.wallet.assignment.divisionId, { id: s.id, name: "Settlement statement", status: s.status, revision: 0, currency: s.currency, amountMinor: s.amountMinor.toString(), walletId: s.walletId, periodStart: s.period.from, periodEnd: s.period.until, detail: "Immutable recorded statement; not proof of payment" });
      if (kind === "payouts" && !(pending && q.status === "PAID")) {
        const payoutWhere = payoutSnapshot ? approvedPayoutsWhere(payoutSnapshot, assignmentWhere, q.policyVersionId)
          : pending ? { ...pendingPayoutFilter, statement: { ...pendingPayoutFilter.statement, period: { ...pendingPayoutFilter.statement.period, ...policyVersion }, wallet: { assignment: assignmentWhere } } }
          : { statement: { wallet: { assignment: assignmentWhere }, ...(q.policyVersionId && { period: { policyVersionId: q.policyVersionId } }) } };
        const payouts = await db.niceJobsPayoutIntent.findMany({
          where: { ...payoutWhere, ...(q.after && { id: { gt: q.after } }),
            ...(q.status === "PAID" ? { receipt: { isNot: null } } : q.status ? { status: q.status, receipt: null } : {}) },
          include: { receipt: true, statement: { include: { wallet: { include: { assignment: true } } } } },
          orderBy: { id: "asc" }, take: q.limit + 1,
        });
        for (const payout of payouts) add(payout.statement.wallet.assignment.divisionId, {
          id: payout.id, statementId: payout.statementId, name: payout.receipt ? "Verified payment" : "Payout intent",
          status: payout.receipt ? "PAID" : payout.status, revision: 0, currency: payout.currency,
          amountMinor: payout.amountMinor.toString(), walletId: payout.statement.walletId,
          detail: payout.receipt ? "Payment verified on " + payout.receipt.verifiedAt.toISOString().slice(0, 10) : "Awaiting verified transfer evidence.",
        });
      }
      if (kind === "exceptions") {
        if (q.status) fail("Exception status filtering is not configured");
        const where = q.financeAttention === "failed"
          ? { id: { in: await failedReconciliationIds(db, { companyId: b.company.id, productId: b.product.id, divisionIds: recordIds, opportunity: q.opportunity }, { after: q.after, search: q.search, assignmentId: q.assignmentId, limit: q.limit + 1 }) } }
          : { ...cursor, summary: { contains: q.search } };
        const exceptions = await db.niceJobsFinanceException.findMany({
          where: { ...where, companyId: b.company.id, divisionId: { in: recordIds } },
          orderBy: { id: "asc" }, take: q.limit + 1,
        });
        for (const e of exceptions) add(e.divisionId, { id: e.id, name: e.code, status: "RECORDED", revision: 0, walletId: e.walletId ?? undefined, detail: e.summary });
      }
      const visible = records.slice(0, q.limit), requestIds = visible.flatMap(r => r.requestId ? [r.requestId] : []);
      if (requestIds.length) {
        const approvals = await db.siaApproval.findMany({ where: { requestId: { in: requestIds } }, include: { approver: { include: { person: true } } }, orderBy: { id: "asc" }, take: 2501 });
        if (approvals.length > 2500) fail("Financial approval history bound exceeded");
        for (const r of visible) r.approvals = approvals.filter(a => a.requestId === r.requestId).map(a => ({ id: a.id, status: a.status, name: a.approver?.person?.displayName ?? "Human approver", comment: a.comment, canDecide: a.approverUserId === userId && a.status === "PENDING" && b.ctx.organizationIds("approval.decide").includes(scopeById.get(r.id)!) }));
      }
      const incentiveTotals = kind === "incentives" ? await db.niceJobsIncentiveEarning.groupBy({ by: ["status", "currency"], where: earningWhere, _sum: { amountMinor: true }, _count: { _all: true } }) : [];
      return { records: visible, nextCursor: records.length > q.limit ? records[q.limit - 1].id : null, companyId: b.company.id, timezone: b.timezone, provider: "NOT_CONFIGURED", incentiveTotals: incentiveTotals.map(row => ({ status: row.status, currency: row.currency, count: row._count._all, amountMinor: row._sum.amountMinor?.toString() ?? null })) };
    });
  }
  async function options(userId: string) {
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId), orgs = b.ctx.organizationIds("nicejobs.finance.policy.read").filter(id => b.ctx.nodes.some(n => n.id === id && n.parentId === b.company.id && n.type === "DIVISION"));
      const divisions = await db.organization.findMany({ where: { id: { in: orgs }, status: "ACTIVE" }, select: { id: true, name: true }, take: 50, orderBy: { id: "asc" } });
      const frameworks = await db.niceJobsPerformanceVersion.findMany({ where: { status: "PUBLISHED", framework: { companyId: b.company.id, divisionId: { in: orgs.filter(id => b.ctx.organizationIds("nicejobs.performance.framework.read").includes(id)) }, jobVersion: { template: { productId: b.product.id } } } }, include: { framework: true }, take: 50, orderBy: { id: "asc" } });
      const points = await db.controlPoint.findMany({ where: { organizationId: { in: orgs.filter(id => b.ctx.organizationIds("control.read").includes(id)) }, status: "ACTIVE", allowSelfApproval: false, kind: { in: ["APPROVAL", "HUMAN_DECISION"] }, requiredPermission: { startsWith: "nicejobs.finance." } }, select: { id: true, name: true, organizationId: true, requiredPermission: true }, take: 50, orderBy: { id: "asc" } });
      const policies = await db.niceJobsIncentiveVersion.findMany({ where: { status: "PUBLISHED", policy: { companyId: b.company.id, divisionId: { in: orgs }, jobVersion: { template: { productId: b.product.id } } } }, include: versionInclude, take: 50, orderBy: { id: "asc" } });
      const templates = await db.niceJobsIncentiveVersion.findMany({ where: { status: "PUBLISHED", publishedAt: { not: null }, policy: { companyId: b.company.id, divisionId: { in: orgs }, jobVersion: { template: { productId: b.product.id } } } }, include: versionInclude, take: 50, orderBy: { id: "asc" } });
      const workforceScopes = orgs.filter(id => b.ctx.organizationIds("person.read").includes(id) && b.ctx.organizationIds("nicejobs.workspace.read").includes(id));
      const assignments = await db.niceJobsAssignment.findMany({ where: { profile: { companyId: b.company.id }, divisionId: { in: workforceScopes }, version: { template: { productId: b.product.id } } }, include: { profile: { include: { person: true } } }, take: 50, orderBy: { id: "asc" } });
      const snapshots = await db.niceJobsPerformanceSnapshot.findMany({ where: { assignment: { profile: { companyId: b.company.id }, divisionId: { in: workforceScopes.filter(id => b.ctx.organizationIds("nicejobs.performance.read").includes(id)) } }, correction: null }, select: { id: true, assignmentId: true, frameworkVersionId: true, periodStart: true, periodEnd: true }, take: 50, orderBy: { id: "asc" } });
      const admissions = await db.niceJobsAdmission.findMany({ where: { companyId: b.company.id, status: "VERIFIED", incentiveEarning: null, referral: { assignment: { divisionId: { in: workforceScopes.filter(id => b.ctx.organizationIds("nicejobs.finance.reconcile").includes(id) && b.ctx.organizationIds("nicejobs.finance.calculate").includes(id)) } } } }, select: { id: true, externalAdmissionId: true, referral: { select: { assignmentId: true, versionId: true } } }, orderBy: { verifiedAt: "desc" }, take: 50 });
      const wallets = await db.niceJobsWallet.findMany({ where: { assignment: { profile: { companyId: b.company.id }, divisionId: { in: workforceScopes.filter(id => b.ctx.organizationIds("nicejobs.finance.wallet.read").includes(id)) } } }, select: { id: true, assignmentId: true, currency: true }, take: 50, orderBy: { id: "asc" } });
      return { divisions, frameworks: frameworks.map(f => ({ id: f.id, name: f.framework.name + " / v" + f.number, divisionId: f.framework.divisionId, jobVersionId: f.framework.jobVersionId, metrics: z.object({ metrics: z.array(metricResult.shape.metric) }).passthrough().parse(JSON.parse(f.definition)).metrics.filter(m => m.active).map(m => ({ id: m.key, name: m.name })) })), points, policies: policies.map(p => ({ id: p.id, name: p.policy.name + " / v" + p.number, divisionId: p.policy.divisionId, jobVersionId: p.policy.jobVersionId, currency: p.currency, ruleType: incentivePolicy.parse(JSON.parse(p.definition)).rule.type })), templates: templates.map(t => ({ id: t.id, name: t.policy.name + " / v" + t.number + " / " + t.status, definition: incentivePolicy.parse(JSON.parse(t.definition)) })), assignments: assignments.map(a => ({ id: a.id, name: a.profile.person.displayName, divisionId: a.divisionId, jobVersionId: a.versionId })), snapshots, admissions, wallets, companyId: b.company.id, capabilities: Object.fromEntries(divisions.map(d => [d.id, ["policy.manage", "calculate", "wallet.open", "wallet.adjust", "settlement.create"].filter(k => b.ctx.organizationIds("nicejobs.finance." + k).includes(d.id))])) };
    });
  }
  async function explanation(userId: string, earningId: string, constraint?: AgentConstraint, ownOnly = true) {
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint); await financialRead(db, b.ctx, "NICE_JOBS_EARNING", earningId, ownOnly);
      const e = await db.niceJobsIncentiveEarning.findUniqueOrThrow({ where: { id: earningId }, include: { policyVersion: { include: versionInclude } } });
      const p = incentivePolicy.parse(JSON.parse(e.policyVersion.definition));
      const proof = e.snapshotId ? await sourceProof(db, b, e.snapshotId, p, true) : null;
      const admission = e.admissionId ? await db.niceJobsAdmission.findUnique({ where: { id: e.admissionId }, select: { status: true, verificationEvidenceReference: true } }) : null;
      const frozen = z.object({ actual: z.string().nullable().optional(), result: z.object({ amountMinor: z.string().nullable(), reason: z.string() }).optional(), calculatedAt: z.string() }).passthrough().parse(JSON.parse(e.calculation));
      const taskSource = !ownOnly && proof?.result.metric.source === "TASK_COMPLETED"
        && proof.s.assignment.profile.personId !== b.personId
        && ["nicejobs.workspace.read", "person.read", "nicejobs.performance.read"].every(key => b.ctx.organizationIds(key).includes(p.divisionId))
        ? { snapshotId: proof.s.id, metricKey: proof.result.metric.key } : undefined;
      return { ...(taskSource && { taskSource }), id: e.id, admissionId:e.admissionId, revision: e.revision, policy: e.policyVersion.policy.name, policyVersion: e.policyVersion.number, assignmentId: e.assignmentId, periodStart: e.periodStart, periodEnd: e.periodEnd, metric: proof?.result.metric.name ?? "Verified admission", source: proof?.result.metric.source ?? "ADMISSION_AND_PAYMENT", actual: frozen.actual ?? null, threshold: p.eligibility.minimumActual, target: proof?.result.metric.target ?? null, rule: p.rule, rounding: p.rounding, status: e.status, eligibility: e.eligibility === "ELIGIBLE" ? "ELIGIBLE" : "NO_PAYABLE_RESULT", amountMinor: e.amountMinor?.toString() ?? null, currency: e.currency, evidence: proof?.result.evidence ?? (e.admissionId && admission ? [{ type: "NiceJobsAdmission", id: e.admissionId }] : []), evidenceCount: proof?.result.evidenceCount ?? (admission ? 1 : 0), sampled: proof?.result.sampled ?? false, calculatedAt: frozen.calculatedAt, calculation: frozen.result?.reason ?? "Verified admission and qualifying net payment; human approval required" };
    });
  }
  async function statementDetail(userId: string, statementId: string, constraint?: AgentConstraint, ownOnly = true) {
    return client.$transaction(async db => {
      const b = await financeBoundary(db, userId, constraint); await financialRead(db, b.ctx, "NICE_JOBS_STATEMENT", statementId, ownOnly);
      const s = await db.niceJobsSettlementStatement.findUniqueOrThrow({ where: { id: statementId }, include: { period: true, lines: { include: { ledger: { select: { type: true, description: true } } }, take: 251 }, payout: { include: { receipt: true } } } });
      if (s.lines.length > 250) fail("Statement detail bound exceeded");
      return { id: s.id, periodStart: s.period.from, periodEnd: s.period.until, amountMinor: s.amountMinor.toString(), currency: s.currency, status: s.status, approvedAt: s.period.approvedAt, walletId: s.walletId, lines: s.lines.map(l => ({ id: l.id, ledgerId: l.ledgerId, type: l.ledger.type, description: l.ledger.description, amountMinor: l.amountMinor.toString() })), deductions: "NOT_CONFIGURED", provider: "NOT_CONFIGURED", payoutStatus: s.payout?.receipt ? "PAID" : s.payout?.status ?? "NOT_REQUESTED", transferredMinor: s.payout?.receipt ? s.payout.amountMinor.toString() : null };
    });
  }
  return { mutate, list, wallet, records, options, explanation, statementDetail, postTrackerAdmission };
}
export const financeService = createFinanceService();
