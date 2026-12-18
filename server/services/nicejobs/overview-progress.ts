import { incentivePolicy } from "./finance-input";
import type { Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError, type AgentConstraint } from "@server/services/authorization/engine";
import { dayBounds, employeeService, localDay } from "./employee";
import { cycleDecision } from "./journey-profile";
import { leadAssignmentChoices, ownLeadAssignment, ownLeadFilter, workspaceAssignments } from "./participant-lead-assignments";
import { leadSummarySelect } from "./lead-sources";
import { opportunityProfile } from "./opportunity-configuration";
import { qualifyingAdmissions } from "./qualifying-admissions";

const employee = employeeService.internal;
const rupees = new Intl.NumberFormat("en-IN");
export function formatOverviewMoney(minor: bigint) {
  const absolute = minor < 0n ? -minor : minor;
  const fraction = absolute % 100n;
  return (minor < 0n ? "−₹" : "₹") + rupees.format(absolute / 100n) + (fraction ? "." + String(fraction).padStart(2, "0") : "");
}

export function currentEarningsMonth(timezone: string) {
  return localDay(new Date(), timezone).slice(0, 7);
}

export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function monthWindow(month: string, timezone: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError("Invalid month");
  return { gte: dayBounds(month + "-01", timezone).start, lt: dayBounds(shiftMonth(month, 1) + "-01", timezone).start };
}

export async function readConfirmedAdmissionEarnings(userId: string, client = prisma) {
  return readTransaction(client, async db => {
    const b = await employee.boundary(db, userId);
    const divisions = b.ctx.organizationIds("nicejobs.finance.self.read");
    if (!divisions.length) throw new AccessError("Financial records unavailable");
    const wallet = { currency: "INR", assignment: { divisionId: { in: divisions }, profile: { personId: b.personId, companyId: b.company.id },
      version: { template: { companyId: b.company.id, productId: b.product.id } } } };
    const credits = await db.niceJobsWalletLedger.aggregate({ where: { wallet, type: "CREDIT", status: "POSTED",
      trackerParticipantId: { not: null }, reversal: null }, _sum: { amountMinor: true }, _count: true });
    return { admissions: credits._count, amountMinor: credits._sum.amountMinor ?? 0n };
  });
}

export async function readMonthlyEarnings(userId: string, month: string, agent?: AgentConstraint, client = prisma) {
  return readTransaction(client, async db => {
    const boundary = await employee.boundary(db, userId, agent);
    const divisions = boundary.ctx.organizationIds("nicejobs.finance.self.read");
    if (!divisions.length) throw new AccessError("Financial records unavailable");
    const assignment = {
      profile: { personId: boundary.personId, companyId: boundary.company.id },
      version: { template: { productId: boundary.product.id, companyId: boundary.company.id } },
      divisionId: { in: divisions }
    };
    const period = monthWindow(month, boundary.reportingTimezone);
    const wallet = { assignment, currency: "INR", createdAt: { lt: period.lt } };
    const available = await db.niceJobsWallet.findFirst({ where: wallet, select: { id: true } });
    // Settlement entries move funds between balances. Only credits and their posted corrections contribute to earnings.
    const ledger = available ? await db.niceJobsWalletLedger.aggregate({
      where: { wallet, currency: "INR", status: "POSTED", createdAt: period, type: { in: ["CREDIT", "ADJUSTMENT", "REVERSAL"] } },
      _sum: { amountMinor: true }
    }) : null;
    const admissions = await qualifyingAdmissions(db, {
      companyId: boundary.company.id, referral: { assignment }, verifiedAt: period
    });
    const confirmed = await db.niceJobsWalletLedger.count({ where: { wallet, type: "CREDIT", trackerParticipantId: { not: null },
      createdAt: period, OR: [{ reversal: null }, { reversal: { createdAt: { gte: period.lt } } }] } });
    return { earnedMinor: ledger ? ledger._sum.amountMinor ?? 0n : null, admissions: admissions + confirmed };
  });
}

export type TrackerTab = "all" | "active" | "completed";
export async function readOwnedAdmission(userId:string, assignmentId:string, admissionId:string) {
  return readTransaction(prisma,async db=>{
    const b = await employee.boundary(db,userId);
    const assignment = await ownLeadAssignment(db,employee,b,assignmentId);
    const where = {id:admissionId,companyId:b.company.id,referral:{assignmentId:assignment.id,companyId:b.company.id,versionId:assignment.versionId}};
    const row = await db.niceJobsAdmission.findFirst({where,select:{id:true,externalAdmissionId:true,externalApplicationId:true,status:true,recordedAt:true,verifiedAt:true}});
    if (!row) throw new AccessError("Admission unavailable");
    const verifiedEligible = row.status === "VERIFIED" && (await qualifyingAdmissions(db,where)) > 0;
    return {...row,verifiedEligible,title:assignment.version.title};
  });
}
export async function readTodayPipeline(userId:string) {
  return readTransaction(prisma,async db => {
    const b = await employee.boundary(db,userId);
    const active = await workspaceAssignments(db,employee,b);
    const scopes = [];
    for (const assignment of active) {
      if ((await b.ctx.decide("nicejobs.lead.self.read",{organizationId:assignment.divisionId})).allowed) scopes.push(assignment);
    }
    const activeCount = new Set(active.map(a => a.version.templateId)).size;
    if (!scopes.length) return {activeCount,pipeline:null};
    const where = {OR:scopes.map(a => ownLeadFilter(b.company.id,a))};
    const [open,total] = await Promise.all([
      db.niceJobsLead.count({where:{...where,workflowInstance:{currentState:{terminal:false}}}}),
      db.niceJobsLead.count({where})
    ]);
    return {activeCount,pipeline:{open,total,roles:[...new Set(scopes.map(a => a.version.title))]}};
  });
}
export async function readAdmissionTracker(userId: string, tab: TrackerTab, after?: string, filters: { search?: string; stage?: string; opportunity?:string; reviewAfter?:string } = {}) {
  return readTransaction(prisma, async db => {
    const b = await employee.boundary(db, userId);
    const assignments=await leadAssignmentChoices(db,employee,b);
    const a=filters.opportunity ? assignments.find(row=>row.id===filters.opportunity) : assignments[0];
    if(!a) throw new AccessError("Enquiry assignment unavailable");
    await b.ctx.requireAccess("nicejobs.lead.self.read", { organizationId: a.divisionId });
    const where = ownLeadFilter(b.company.id,a);
    if (filters.search) where.OR = [{name:{contains:filters.search.slice(0,120),mode:"insensitive"}},{id:{equals:filters.search.slice(0,120)}}];
    if (filters.stage) where.AND = [{workflowInstance:{currentState:{key:{equals:filters.stage.slice(0,120),mode:"insensitive"}}}}];
    const intake = ["nicejobs.lead.self.read","nicejobs.lead.perform","nicejobs.lead.claim"].every(key=>b.ctx.organizationIds(key).includes(a.divisionId))
      ? await db.niceJobsLeadPolicy.findMany({where:{companyId:b.company.id,divisionId:a.divisionId,status:"ACTIVE",claimAllowed:true,
          division:{status:"ACTIVE"},definition:{status:"ACTIVE",organizationId:a.divisionId,projectId:null},eligibility:{some:{versionId:a.versionId}}},
        select:{id:true,name:true,allowedSources:true}, orderBy:{name:"asc"}}) : [];
    const active = { workflowInstance: { currentState: { terminal: false } } };
    const completed = { workflowInstance: { currentState: { terminal: true } } };
    const [allCount, activeCount, completedCount, rows, admissions] = await Promise.all([
      db.niceJobsLead.count({ where }),
      db.niceJobsLead.count({ where: { ...where, ...active } }),
      db.niceJobsLead.count({ where: { ...where, ...completed } }),
      db.niceJobsLead.findMany({
        where: { ...where, ...(tab === "all" ? {} : tab === "active" ? active : completed), ...(after ? { id: { gt: after } } : {}) },
        select: leadSummarySelect, orderBy: { id: "asc" }, take: 16
      }),
      db.niceJobsAdmission.findMany({where:{companyId:b.company.id,...(filters.reviewAfter ? {id:{lt:filters.reviewAfter}} : {}),referral:{assignmentId:a.id,companyId:b.company.id,versionId:a.versionId}},
        select:{id:true,externalApplicationId:true,externalAdmissionId:true,status:true,recordedAt:true,verifiedAt:true},orderBy:{id:"desc"},take:16})
    ]);
    return {
      counts: { all: allCount, active: activeCount, completed: completedCount },
      rows: rows.slice(0, 15), next: rows.length > 15 ? rows[14].id : null, role: a.title, assignments, assignmentId:a.id,
      admissions:admissions.slice(0,15),hasMoreAdmissions:admissions.length>15,versionId:a.versionId, intake:intake.filter(p=>(JSON.parse(p.allowedSources) as string[]).includes("MANUAL")),
      divisionId: a.divisionId, canCreate: b.ctx.organizationIds("nicejobs.lead.manage").includes(a.divisionId) && b.ctx.organizationIds("nicejobs.lead.pool.read").includes(a.divisionId)
    };
  });
}

export async function readWorkerTerms(userId: string) {
  return readTransaction(prisma, async db => {
    const boundary = await employee.boundary(db, userId);
    const assignments = await workspaceAssignments(db, employee, boundary);
    return assignments.map(assignment => {
      const incentives = opportunityProfile(assignment.version.configuration)?.incentives;
      return { role: assignment.version.title, versionId: assignment.versionId, text: incentives?.status === "CONFIRMED" ? incentives.text : null,
        applicable: incentives?.status !== "NOT_APPLICABLE" };
    });
  });
}

export async function readMonthlyActivity(userId: string, month: string) {
  return readTransaction(prisma, async db => {
    const b = await employee.boundary(db, userId);
    const assignments = await workspaceAssignments(db, employee, b);
    if (!assignments.length) throw new AccessError("No active assignment in this workspace");
    const period = monthWindow(month, b.reportingTimezone);
    const onboardingIds = assignments.flatMap(a => a.onboardingId ? [a.onboardingId] : []);
    const canTrain = onboardingIds.length > 0 && (await b.ctx.decide("nicejobs.onboarding.self", { organizationId: b.product.division!.id })).allowed;
    const taskScopes: Prisma.TaskWhereInput[] = [];
    for (const a of assignments) {
      const scope = { organizationId: a.divisionId };
      const allowed = (await b.ctx.decide("nicejobs.work.read", scope)).allowed || (await b.ctx.decide("task.read", scope)).allowed
        || b.ctx.grants.some(grant => grant.key === "task.read" && grant.projectId && grant.organizationId === a.divisionId);
      if (allowed) taskScopes.push(employee.taskWhere(b, a));
    }
    const canReadTasks = taskScopes.length > 0;
    const training = { onboardingId: { in:onboardingIds }, phase: { in: ["ORIENTATION", "OJT", "ASSESSMENT"] }, assignedAt: period };
    const tasks = { OR: taskScopes, dueDate: period };
    const [trainingTotal, trainingDone, tasksTotal, tasksDone, review] = await Promise.all([
      canTrain ? db.niceJobsTrainingProgress.count({ where: training }) : null,
      canTrain ? db.niceJobsTrainingProgress.count({ where: { ...training, completedAt: { lt: period.lt }, status: { in: ["COMPLETED", "APPROVED"] } } }) : null,
      canReadTasks ? db.task.count({ where: tasks }) : null,
      canReadTasks ? db.task.count({ where: { ...tasks, status: "COMPLETED", completionDate: { lt: period.lt } } }) : null,
      canTrain ? db.niceJobsTrainingReview.findFirst({ where: { onboardingId: {in:onboardingIds}, kind: "ASSESSMENT", reviewedAt: period },
        select: { feedback: true, requirements: true }, orderBy: { reviewedAt: "desc" } }) : null
    ]);
    let nextMonth: string | undefined;
    if (review?.requirements) {
      try { nextMonth = cycleDecision.safeParse(JSON.parse(review.requirements)).data?.nextMonth; } catch { /* Older reviews may contain a plain-text requirement. */ }
    }
    return { role: assignments.map(a=>a.version.title).join(", "), trainingTotal, trainingDone, tasksTotal, tasksDone, feedback: review?.feedback, nextMonth };
  });
}

// Only publish worker-facing terms for opportunities the participant actually holds.
export async function readParticipantIncentives(userId:string, month:string) {
  return readTransaction(prisma,async db=>{
    const b=await employee.boundary(db,userId), scopes=b.ctx.organizationIds("nicejobs.finance.self.read");
    if (!scopes.length) throw new AccessError("Financial records unavailable");
    const period=monthWindow(month,b.reportingTimezone);
    const rows=await db.niceJobsIncentiveVersion.findMany({where:{publishedAt:{lt:period.lt},effectiveAt:{lt:period.lt},
      status:{in:["PUBLISHED","ARCHIVED"]},OR:[{expiresAt:null},{expiresAt:{gt:period.gte}}],
      policy:{companyId:b.company.id,divisionId:{in:scopes},jobVersion:{template:{productId:b.product.id,companyId:b.company.id},
        assignments:{some:{profile:{personId:b.personId,companyId:b.company.id},divisionId:{in:scopes}}}}}},
      select:{id:true,number:true,definition:true,effectiveAt:true,expiresAt:true,policyId:true,currency:true,
        policy:{select:{name:true,divisionId:true,jobVersionId:true,jobVersion:{select:{title:true}}}}},
      orderBy:[{effectiveAt:"desc"},{number:"desc"}]});
    const allowedAssignments=await db.niceJobsAssignment.findMany({where:{profile:{personId:b.personId,companyId:b.company.id},
      divisionId:{in:scopes},version:{template:{companyId:b.company.id,productId:b.product.id}}},
      select:{versionId:true,divisionId:true}});
    const seen=new Set<string>(), policies=[];
    for(const row of rows){
      if(seen.has(row.policyId)) continue;
      seen.add(row.policyId);
      if(!allowedAssignments.some(a=>a.versionId===row.policy.jobVersionId && a.divisionId===row.policy.divisionId)) continue;
      const p=incentivePolicy.safeParse(JSON.parse(row.definition));
      if(!p.success || p.data.currency!==row.currency || p.data.divisionId!==row.policy.divisionId || p.data.jobVersionId!==row.policy.jobVersionId) continue;
      policies.push({id:row.id,name:row.policy.name,job:row.policy.jobVersion.title,jobVersionId:row.policy.jobVersionId,number:row.number,currency:p.data.currency,
        effectiveAt:row.effectiveAt,expiresAt:row.expiresAt,rule:p.data.rule,rounding:p.data.rounding});
    }
    return policies;
  });
}
