import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { operationalEvent } from "../../services/domain/operational-events";

// Called inside a transaction by the local preview seed and the disposable PostgreSQL test.
export async function seedParticipantEnquiries(db: Prisma.TransactionClient, companyId: string, divisionId: string,
  coordinator: { id: string; personId: string }, advisorId: string, mentorId: string) {
  const target = new URL(process.env.DATABASE_URL ?? "");
  if (target.protocol !== "postgresql:" || !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !/^\/nicejobs_(?:admin_demo|test)_[a-f0-9]{32}$/.test(target.pathname)) throw new Error("Local demo or test database required");
  const identity = { organizationId: divisionId, scopeKey: "organization", key: "demo-participant-enquiries", version: 1 };
  if (await db.workflowDefinition.findUnique({ where: { organizationId_scopeKey_key_version: identity } })) return;
  const worker = async (id: string) => {
    const assignment = await db.niceJobsAssignment.findFirstOrThrow({ where: { id, divisionId, profile: { companyId } },
      select: { id: true, versionId: true, profile: { select: { personId: true } } } });
    const user = await db.user.findFirstOrThrow({ where: { personId: assignment.profile.personId }, select: { id: true, personId: true } });
    return { assignment, user };
  };
  const advisor = await worker(advisorId), mentor = await worker(mentorId);
  const workflow = await db.workflowDefinition.create({ data: {
    ...identity, name: "Enquiry intake (Demo)", status: "ACTIVE", projectId: null,
    states: { create: { key: "NEW", name: "New enquiry", initial: true } },
  }, include: { states: true } });
  const policy = await db.niceJobsLeadPolicy.create({ data: {
    companyId, divisionId, name: "Career Hub enquiries (Demo)", definitionId: workflow.id, createdByUserId: coordinator.id,
    allowedSources: JSON.stringify(["MANUAL", "COMPANY"]), followupRequiredStates: "[]", claimAllowed: true, unassignAllowed: true,
    eligibility: { create: [advisor, mentor].map(({ assignment }) => ({ versionId: assignment.versionId })) },
  } });
  for (const [index, owner] of [advisor, mentor, advisor, null].entries()) {
    const actor = owner?.user ?? coordinator;
    const name = ["Anita Joshi", "Vikram Bose", "Lina Mathew", "Staff intake"][index] + " (Demo)";
    const reference = "demo-participant-enquiries:" + index;
    const lead = await db.niceJobsLead.create({ data: {
      companyId, divisionId, policyId: policy.id, name, phone: "+1202555019" + index,
      source: owner ? "MANUAL" : "COMPANY", externalReference: reference, metadata: JSON.stringify({ demo: true }),
      currentWorkerAssignmentId: owner?.assignment.id ?? null,
      ...(owner && { assignments: { create: { workerAssignmentId: owner.assignment.id, assignedByUserId: actor.id, reason: "Sample participant intake" } } }),
    } });
    const instance = await db.workflowInstance.create({ data: {
      organizationId: divisionId, definitionId: workflow.id, currentStateId: workflow.states[0].id,
      resourceType: "NICE_JOBS_LEAD", resourceId: lead.id, title: name, creatorUserId: actor.id,
      idempotencyKey: randomUUID(), fingerprint: reference,
    } });
    await db.niceJobsLead.update({ where: { id: lead.id }, data: { workflowInstanceId: instance.id } });
    const event = await operationalEvent(db, { actorUserId: actor.id, actorPersonId: actor.personId, organizationId: divisionId,
      entityType: "NiceJobsLead", entityId: lead.id, action: "nicejobs.lead.create", reference, result: "SUCCESS",
      metadata: { demo: true, ...(owner && { contactConsent: true }) } });
    await db.niceJobsLeadActivity.create({ data: { leadId: lead.id, kind: "CREATE", eventId: event.id, workerAssignmentId: owner?.assignment.id ?? null } });
  }
}
