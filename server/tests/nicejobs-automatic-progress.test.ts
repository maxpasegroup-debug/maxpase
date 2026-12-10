import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { ensureOfferEnrollment } from "@server/services/nicejobs/offer-enrollment";
import { provisionReadinessAssignment } from "@server/services/nicejobs/assignment-provision";

vi.mock("../services/nicejobs/participant-work-access", () => ({ enableParticipantWorkAccess: vi.fn() }));
vi.mock("../services/nicejobs/applicant-workspace-access", () => ({ enableActivatedApplicantWorkspace: vi.fn().mockResolvedValue(undefined) }));

const configuration = {
  schemaVersion: 1,
  programmeSetup: { managerUserId: "manager", publicationReviewerUserId: null, ojtReviewerUserId: "ojt", readinessReviewerUserId: "readiness", engagementApproval: null, compensationApproval: null, policyApproval: null, trainingOutcomes: "" },
  orientation: { modules: [{ key: "basics", title: "Basics", order: 1, lessons: [
    { key: "intro", title: "Introduction", order: 1, type: "TEXT", text: "Program introduction", completion: "ACKNOWLEDGE" },
  ] }] },
  ojt: null,
  readiness: null,
};

const application = { id: "application", versionId: "version", area: { version: { configuration: JSON.stringify(configuration) } } };

describe("automatic training enrollment", () => {
  it("reuses the single enrollment for the accepted application", async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: "existing" });
    const db = { niceJobsOnboarding: { findUnique } } as unknown as Prisma.TransactionClient;
    await expect(ensureOfferEnrollment(db, application, { id: "offer" })).resolves.toEqual({ enrollment: { id: "existing" }, created: false });
    expect(findUnique).toHaveBeenCalledWith({ where: { applicationId: "application" } });
  });

  it("creates the reviewed enrollment, nominated reviewers and orientation progress", async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = {
      niceJobsOnboarding: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "enrollment", status: "NOT_STARTED", ...data })) },
      niceJobsTrainingPlan: { upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => ({ id: "plan", ...create })) },
      niceJobsTrainingProgress: { createMany },
      user: { findFirst: vi.fn(async ({ where }: { where: { id: string } }) => ({ personId: where.id === "ojt" ? "ojt-person" : "readiness-person" })) },
    } as unknown as Prisma.TransactionClient;
    const result = await ensureOfferEnrollment(db, application, { id: "offer" });
    expect(result.created).toBe(true);
    expect(result.enrollment).toMatchObject({ applicationId: "application", offerId: "offer", planId: "plan", reviewerUserId: "ojt", reviewerPersonId: "ojt-person", readinessReviewerUserId: "readiness", readinessReviewerPersonId: "readiness-person" });
    expect(createMany).toHaveBeenCalledWith({ data: [{ onboardingId: "enrollment", phase: "ORIENTATION", key: "intro" }] });
  });
});

describe("automatic job assignment", () => {
  it("keeps one active assignment when the readiness replay runs twice", async () => {
    const db = { niceJobsAssignment: { findUnique: vi.fn().mockResolvedValue({ id: "assignment" }) } } as unknown as Prisma.TransactionClient;
    const result = await provisionReadinessAssignment(db, {
      companyId: "company", productId: "product", candidateId: "candidate", divisionId: "division",
      versionId: "version", templateCode: "JOB-001", configuration: null, onboardingId: "onboarding",
      readinessReviewId: "review", actor: { userId: "reviewer", personId: "reviewer-person" }, now: new Date(),
    });
    expect(result).toEqual({ assignment: { id: "assignment" }, created: false });
  });

  it("creates the active assignment from the approved readiness decision", async () => {
    const now = new Date("2026-12-09T10:00:00Z");
    const createJobs = vi.fn();
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "assignment", divisionId: data.divisionId, profile: { personId: data.profileId, companyId: "company" }, ...data }));
    const db = {
      task: { createMany: createJobs },
      niceJobsAssignment: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create },
      membership: { findFirst: vi.fn().mockResolvedValue({ id: "membership" }) },
      user: { findFirst: vi.fn().mockResolvedValue({ personId: "manager-person" }) },
      person: { update: vi.fn().mockResolvedValue({ id: "candidate" }) },
      niceJobsWorkerProfile: { upsert: vi.fn().mockResolvedValue({ id: "profile" }) },
    } as unknown as Prisma.TransactionClient;
    const result = await provisionReadinessAssignment(db, {
      companyId: "company", productId: "product", candidateId: "candidate", divisionId: "division",
      versionId: "version", templateCode: "JOB-001", configuration: null, onboardingId: "onboarding",
      readinessReviewId: "review", managerUserId: "manager", actor: { userId: "reviewer", personId: "reviewer-person" }, now,
    });
    expect(result.created).toBe(true);
    expect(createJobs.mock.calls[0][0].data).toHaveLength(3);
    expect(createJobs.mock.calls[0][0].data[0]).toMatchObject({
      assigneePersonId: "candidate", niceJobsAssignmentId: "assignment", status: "TODO", isLevelTraining: true,
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      profileId: "profile", versionId: "version", divisionId: "division", managerId: "manager-person",
      status: "ACTIVE", lifecycle: "ACTIVE", startDate: now, onboardingId: "onboarding",
      readinessReviewId: "review", activatedAt: now, activatedByUserId: "reviewer",
    }) }));
  });
});
