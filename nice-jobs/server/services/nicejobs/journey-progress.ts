import { prisma } from "@server/models/db";
import { employeeService } from "./employee";
import { qualifyingAdmissions } from "./qualifying-admissions";
import { cycleDecision } from "./journey-profile";

export async function participantProgress(userId: string) {
  return prisma.$transaction(async db => {
    const employee = employeeService.internal;
    const boundary = await employee.boundary(db, userId);
    const assignment = await employee.own(db, boundary);
    const scope = { organizationId: assignment.divisionId };
    const seeLeads = (await boundary.ctx.decide("nicejobs.lead.self.read", scope)).allowed;
    const seeFinance = (await boundary.ctx.decide("nicejobs.finance.self.read", scope)).allowed;
    const training = (await boundary.ctx.decide("nicejobs.onboarding.self", { organizationId: boundary.product.division!.id })).allowed;
    const referral = { companyId: boundary.company.id, referral: { assignmentId: assignment.id } };
    const [handled, enquiries, admissions, completed, review] = await Promise.all([
      seeLeads ? db.niceJobsLead.count({ where: { companyId: boundary.company.id, divisionId: assignment.divisionId, activities: { some: { workerAssignmentId: assignment.id, visibility: "WORKER", kind: { in: ["CONTACT", "COMPLETE"] } } } } }) : null,
      seeFinance ? db.niceJobsSourceEvent.groupBy({ by: ["externalApplicationId"], where: { ...referral, eventType: "ENQUIRY_CONFIRMED", status: "VERIFIED", externalApplicationId: { not: null } } }) : null,
      seeFinance ? qualifyingAdmissions(db, referral) : null,
      training && assignment.onboardingId ? db.niceJobsTrainingProgress.count({ where: { onboardingId: assignment.onboardingId, phase: { in: ["ORIENTATION","OJT","ASSESSMENT"] }, completedAt: { not: null }, status: { in: ["COMPLETED", "APPROVED"] } } }) : null,
      training && assignment.onboardingId ? db.niceJobsTrainingReview.findFirst({ where: { onboardingId: assignment.onboardingId, kind: "ASSESSMENT" }, orderBy: { reviewedAt: "desc" }, select: { requirements: true, feedback: true, reviewedAt: true } }) : null
    ]);
    return { handled, enquiries: enquiries?.length ?? null, admissions, completed, review: review ? { feedback: review.feedback, decision: cycleDecision.safeParse(JSON.parse(review.requirements ?? "null")).data } : null };
  }, { timeout: 30000 });
}
