import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { isHttpsResource } from "@server/services/security/urls";
import { createEmployeeService } from "./employee";
import { workspaceAssignments } from "./participant-lead-assignments";
import { managementDivisionIds } from "./management-scope";
import { trainingNavigation } from "./onboarding";
import { createContentFiles } from "./content-files";
import { NiceJobsError } from "./input";

const resource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), title: plainText(160, 1), value: plainText(6000, 1) }),
  z.object({ kind: z.literal("link"), title: plainText(160, 1), value: z.string().trim().max(2048).refine(isHttpsResource, "Use an HTTPS resource link.") }),
  z.object({ kind: z.literal("file"), title: plainText(160, 1), value: z.string().uuid() }),
]);
const resources = z.array(resource).min(1).max(12);
const lessonInput = z.object({ id: z.string().uuid(), divisionId: z.string().min(1).max(200), title: plainText(200, 1), instructions: plainText(4000, 1), resources });
const practiceInput = z.object({ lessonId: z.string().uuid(), attempt: z.number().int().positive(), response: plainText(4000, 1) });
const reviewInput = z.object({ id: z.string().uuid(), status: z.enum(["COMPLETE", "REVISION"]), feedback: plainText(2000, 1) });
const lessonOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;
const pageSize = 12;
type DB = Prisma.TransactionClient;
type Boundary = Awaited<ReturnType<ReturnType<typeof createEmployeeService>["internal"]["boundary"]>>;
const manage = "nicejobs.orientation.manage";
const read = "nicejobs.onboarding.read";
const review = "nicejobs.ojt.review";

export function createAdvisorTraining(client: PrismaClient = prisma, files = createContentFiles(client)) {
  const employee = createEmployeeService(client).internal;

  function adminAreas(b: Boundary, divisionId?: string, permission = read) {
    return managementDivisionIds(b.ctx, b.company.id, divisionId, read, permission);
  }

  async function learnerAreas(db: DB, b: Boundary) {
    const assignments = await workspaceAssignments(db, employee, b);
    const ids = new Set(assignments.filter(a => a.version.template.code === "JOB-001").map(a => a.divisionId));
    if ((await trainingNavigation(b.ctx, b.product.division!.id)).own) {
      const enrolled = await db.niceJobsOnboarding.findMany({
        where: { status: { not: "CANCELLED" }, assignment: null, offer: { status: "ACCEPTED", acceptedAt: { not: null } },
          application: { candidateId: b.personId, status: "OFFER_ACCEPTED", companyId: b.company.id,
            area: { division: { status: "ACTIVE", parentId: b.company.id }, version: { template: { code: "JOB-001", companyId: b.company.id, productId: b.product.id } } } } },
        select: { application: { select: { id: true, versionId: true, divisionId: true } }, offer: { select: { applicationId: true } }, plan: { select: { versionId: true } } },
      });
      for (const { application, offer, plan } of enrolled) {
        if (offer.applicationId === application.id && plan.versionId === application.versionId) ids.add(application.divisionId);
      }
    }
    return [...ids];
  }

  function pagination(after?: string) {
    return { orderBy: [...lessonOrder], take: pageSize + 1, ...(after && z.string().uuid().safeParse(after).success ? { cursor: { id: after }, skip: 1 } : {}) };
  }
  function page<T extends { id: string; resources: Prisma.JsonValue }>(rows: T[]) {
    return { lessons: rows.slice(0, pageSize).map(row => ({ ...row, resources: resources.parse(row.resources) })),
      next: rows.length > pageSize ? rows[pageSize - 1].id : undefined };
  }

  async function management(userId: string, divisionId?: string, after?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = adminAreas(b, divisionId);
      const editors = adminAreas(b, divisionId, manage);
      const reviewers = adminAreas(b, divisionId, review);
      const rows = await db.niceJobsAdvisorLesson.findMany({ where: { divisionId: { in: areas } },
        include: { division: { select: { name: true } } }, ...pagination(after) });
      const pending = await db.niceJobsAdvisorPractice.findMany({
        where: { status: "SUBMITTED", lesson: { divisionId: { in: reviewers } }, advisor: { personId: { not: b.personId } } },
        include: { lesson: { select: { title: true, instructions: true } }, advisor: { select: { person: { select: { displayName: true } } } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 20,
      });
      return { ...page(rows), pending, canReview: reviewers.length > 0,
        areas: await db.organization.findMany({ where: { id: { in: editors }, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) };
    });
  }
  async function assigned(userId: string, after?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = await learnerAreas(db, b);
      const rows = await db.niceJobsAdvisorLesson.findMany({ where: { divisionId: { in: areas } },
        include: { attempts: { where: { advisorId: userId }, orderBy: { attempt: "desc" }, take: 2 } }, ...pagination(after) });
      return page(rows);
    });
  }
  async function publish(userId: string, raw: unknown) {
    const input = lessonInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      if (!adminAreas(b, input.divisionId, manage).length) throw new AccessError("You cannot assign lessons in this business area.");
      for (const r of input.resources) if (r.kind === "file") await files.authorizeIn(db, userId, input.divisionId, r.value);
      await db.niceJobsAdvisorLesson.create({ data: { ...input, authorId: userId } });
    }, { timeout: 30000 });
  }
  async function submit(userId: string, raw: unknown) {
    const input = practiceInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const areas = await learnerAreas(db, b);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: input.lessonId, divisionId: { in: areas } }, select: { id: true } });
      if (!lesson) throw new AccessError("This lesson is unavailable for your account.");
      const last = await db.niceJobsAdvisorPractice.findFirst({ where: { lessonId: lesson.id, advisorId: userId }, orderBy: { attempt: "desc" } });
      if (input.attempt !== (last?.attempt ?? 0) + 1 || last && last.status !== "REVISION") throw new NiceJobsError("Your practice status changed. Refresh this lesson to see the latest response.");
      await db.niceJobsAdvisorPractice.create({ data: { ...input, advisorId: userId } });
    });
  }
  async function decide(userId: string, raw: unknown) {
    const input = reviewInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const changed = await db.niceJobsAdvisorPractice.updateMany({
        where: { id: input.id, status: "SUBMITTED", advisor: { personId: { not: b.personId } }, lesson: { divisionId: { in: adminAreas(b, undefined, review) } } },
        data: { status: input.status, feedback: input.feedback, reviewerId: userId, reviewedAt: new Date() },
      });
      if (!changed.count) throw new NiceJobsError("This response is no longer available for review. Refresh the review queue.");
    });
  }
  async function attachment(userId: string, lessonId: string, fileId: string, admin: boolean) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = admin ? adminAreas(b) : await learnerAreas(db, b);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: lessonId, divisionId: { in: areas } } });
      if (!lesson || !resources.parse(lesson.resources).some(r => r.kind === "file" && r.value === fileId)) throw new AccessError("Training file unavailable.");
      const file = await db.niceJobsContentFile.findFirst({ where: { id: fileId, organizationId: lesson.divisionId, companyId: b.company.id } });
      if (!file) throw new AccessError("Training file unavailable.");
      return file;
    });
  }
  return { management, assigned, publish, submit, decide, attachment };
}
export const advisorTraining = createAdvisorTraining();
