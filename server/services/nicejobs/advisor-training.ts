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
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { storedConfiguration } from "./programme-checklist";

const resource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), title: plainText(160, 1), value: plainText(6000, 1) }),
  z.object({ kind: z.literal("link"), title: plainText(160, 1), value: z.string().trim().max(2048).refine(isHttpsResource, "Use an HTTPS resource link.") }),
  z.object({ kind: z.literal("file"), title: plainText(160, 1), value: z.string().uuid() }),
]);
const resources = z.array(resource).min(1).max(12);
const lessonInput = z.object({ id: z.string().uuid(), divisionId: z.string().min(1).max(200), jobKey: z.string().min(1).max(77).nullable().optional(),
  journeyLevel: z.number().int().positive().max(2147483647).optional(), newLevelTitle: plainText(100, 1).optional(),
  title: plainText(200, 1), instructions: plainText(4000).default(""), resources });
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

  async function jobChoices(db: DB, b: Boundary, divisionIds: string[], jobKey?: string) {
    const versions = await db.niceJobsVersion.findMany({
      where: { publishedAt: { not: null }, publishedFor: { is: { companyId: b.company.id, productId: b.product.id,
        status: "PUBLISHED", ...(jobKey && { code: jobKey.split("/")[0] }) } },
        areas: { some: { divisionId: { in: divisionIds }, division: { status: "ACTIVE" } } } },
      select: { title: true, configuration: true, template: { select: { code: true } },
        areas: { where: { divisionId: { in: divisionIds }, division: { status: "ACTIVE" } }, select: { divisionId: true } } },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    });
    const choices = versions.flatMap(version => {
      const areas = version.areas.map(area => area.divisionId);
      const roles = storedConfiguration(version.configuration)?.posting?.roles;
      return roles?.length ? roles.map(role => ({ key: journeyJobKey(version.template.code, role.id), title: role.title, areas }))
        : [{ key: version.template.code, title: version.title, areas }];
    });
    // Participants keep learning against the accepted role when hiring pauses or a new version replaces it.
    const earlier = await db.niceJobsApplication.findMany({
      where: { companyId: b.company.id, divisionId: { in: divisionIds }, status: "OFFER_ACCEPTED",
        offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
        area: { division: { status: "ACTIVE" }, version: { publishedAt: { not: null },
          template: { productId: b.product.id, status: { not: "ARCHIVED" }, ...(jobKey && { code: jobKey.split("/")[0] }) },
          NOT: { publishedFor: { is: { status: "PUBLISHED" } } } } } },
      distinct: ["versionId", "divisionId", "postingRoleId"], orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: { divisionId: true, postingRoleId: true, area: { select: { version: { select: {
        title: true, configuration: true, template: { select: { code: true } },
      } } } } },
    });
    for (const row of earlier) {
      const version = row.area.version;
      const key = journeyJobKey(version.template.code, row.postingRoleId);
      const choice = choices.find(job => job.key === key);
      if (choice) {
        if (!choice.areas.includes(row.divisionId)) choice.areas = [...choice.areas, row.divisionId];
      } else {
        const role = storedConfiguration(version.configuration)?.posting?.roles?.find(item => item.id === row.postingRoleId);
        choices.push({ key, title: role?.title ?? version.title, areas: [row.divisionId] });
      }
    }
    return choices;
  }

  async function learnerAccess(db: DB, b: Boundary) {
    const assignments = await workspaceAssignments(db, employee, b);
    const jobs: Prisma.NiceJobsAdvisorLessonWhereInput[] = assignments.map(row => ({ divisionId: row.divisionId, jobKey: row.version.template.code, journeyLevel: null }));
    const joined: { divisionId: string; jobKey: string; reference: string; title: string }[] = [];
    const participantAreas = managementDivisionIds(b.ctx, b.company.id, undefined, "nicejobs.application.self", "organization.read");
    const areas = new Set([...participantAreas, ...assignments.map(row => row.divisionId)]);
    const registrationArea = b.product.division!.id;
    if (participantAreas.includes(registrationArea)) {
      const canLearn = (await trainingNavigation(b.ctx, registrationArea)).own;
      const accepted = await db.niceJobsApplication.findMany({
        where: { candidateId: b.personId, status: "OFFER_ACCEPTED", companyId: b.company.id, offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
          area: { division: { parentId: b.company.id, status: "ACTIVE" }, version: { template: { productId: b.product.id, companyId: b.company.id, status: { not: "ARCHIVED" } } } } },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        select: { id: true, reference: true, postingRoleId: true, divisionId: true, versionId: true, area: { select: { version: { select: { title: true, configuration: true, template: { select: { code: true } } } } } },
          onboarding: { select: { status: true, assignment: { select: { id: true } },
            offer: { select: { applicationId: true, status: true, acceptedAt: true } }, plan: { select: { versionId: true } } } } },
      });
      const activeAssignments = new Set(assignments.map(a => a.id));
      for (const row of accepted) {
        const enrollment = row.onboarding;
        if (enrollment && (enrollment.status === "CANCELLED" || enrollment.offer.applicationId !== row.id || enrollment.offer.status !== "ACCEPTED" ||
          !enrollment.offer.acceptedAt || enrollment.plan.versionId !== row.versionId || enrollment.assignment && !activeAssignments.has(enrollment.assignment.id))) continue;
        const includesStandaloneLessons = Boolean(row.postingRoleId || canLearn && enrollment);
        if (includesStandaloneLessons) areas.add(row.divisionId);
        const version = row.area.version;
        const jobKey = journeyJobKey(version.template.code, row.postingRoleId);
        const role = row.postingRoleId && storedConfiguration(version.configuration)?.posting?.roles?.find(item => item.id === row.postingRoleId);
        jobs.push({ divisionId: row.divisionId, jobKey, ...(!includesStandaloneLessons && { journeyLevel: { not: null } }) });
        joined.push({ reference: row.reference, divisionId: row.divisionId, jobKey, title: role ? role.title : version.title });
      }
    }
    const scope: Prisma.NiceJobsAdvisorLessonWhereInput = { division: { status: "ACTIVE" }, OR: [{ divisionId: { in: [...areas] }, jobKey: null }, ...jobs] };
    return { scope, joined };
  }

  function pagination(after?: string) {
    return { orderBy: [...lessonOrder], take: pageSize + 1, ...(after && z.string().uuid().safeParse(after).success ? { cursor: { id: after }, skip: 1 } : {}) };
  }
  async function page<T extends { id: string; divisionId: string; resources: Prisma.JsonValue }>(db: Prisma.TransactionClient, companyId: string, rows: T[]) {
    const lessons = rows.slice(0, pageSize).map(({ resources: stored, ...row }) => ({ ...row, resources: resources.parse(stored) }));
    const ids = lessons.flatMap(row => row.resources.filter(r => r.kind === "file").map(r => r.value));
    const files = ids.length ? await db.niceJobsContentFile.findMany({ where: { companyId, id: { in: ids },
      organizationId: { in: lessons.map(row => row.divisionId) } }, select: { id: true, organizationId: true, mediaType: true } }) : [];
    const byId = new Map(files.map(file => [file.id, file]));
    return { lessons: lessons.map(row => ({ ...row, resources: row.resources.map(r => {
      const file = r.kind === "file" ? byId.get(r.value) : undefined;
      return file?.organizationId === row.divisionId ? { ...r, mediaType: file.mediaType } : r;
    }) })), next: rows.length > pageSize ? rows[pageSize - 1].id : undefined };
  }

  async function management(userId: string, divisionId?: string, after?: string, composing = false) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = adminAreas(b, divisionId);
      const editors = adminAreas(b, divisionId, manage);
      const reviewers = adminAreas(b, divisionId, review);
      const rows = await db.niceJobsAdvisorLesson.findMany({ where: { divisionId: { in: areas } },
        include: { division: { select: { name: true } }, level: { select: { title: true } } }, ...pagination(after) });
      const pending = await db.niceJobsAdvisorPractice.findMany({
        where: { status: "SUBMITTED", lesson: { divisionId: { in: reviewers } }, advisor: { personId: { not: b.personId } } },
        include: { lesson: { select: { title: true, instructions: true } }, advisor: { select: { person: { select: { displayName: true } } } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 20,
      });
      return { ...await page(db, b.company.id, rows), pending, canReview: reviewers.length > 0,
        levels: composing && editors.length ? await db.niceJobsJobJourneyLevel.findMany({
          where: { divisionId: { in: editors } }, orderBy: { position: "asc" },
        }) : [],
        jobs: composing && editors.length ? await jobChoices(db, b, editors) : [],
        areas: await db.organization.findMany({ where: { id: { in: editors }, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) };
    });
  }
  async function levelsByJob(userId: string, divisionId?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const readable = adminAreas(b, divisionId);
      if (!readable.length) return [];
      const jobs = await jobChoices(db, b, readable);
      if (!jobs.length) return [];
      const editable = new Set(adminAreas(b, divisionId, manage));
      const areas = await db.organization.findMany({ where: { id: { in: readable }, status: "ACTIVE" },
        select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
      const levels = await db.niceJobsJobJourneyLevel.findMany({
        where: { divisionId: { in: readable }, jobKey: { in: jobs.map(job => job.key) } },
        select: { divisionId: true, jobKey: true, position: true, title: true, _count: { select: { lessons: true } } },
        orderBy: { position: "asc" },
      });
      const levelsByKey = new Map<string, typeof levels>();
      for (const level of levels) {
        const existing = levelsByKey.get(level.jobKey);
        if (existing) existing.push(level);
        else levelsByKey.set(level.jobKey, [level]);
      }
      return jobs.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key)).map(job => ({
        key: job.key, title: job.title,
        areas: areas.filter(area => job.areas.includes(area.id)).map(area => ({
          ...area, canManage: editable.has(area.id),
          levels: (levelsByKey.get(job.key) ?? []).filter(level => level.divisionId === area.id),
        })),
      }));
    });
  }

  async function journeys(userId: string, reference?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const { joined } = await learnerAccess(db, b);
      const selected = reference ? joined.filter(job => job.reference === reference) : joined;
      if (!selected.length) return [];
      const levels = await db.niceJobsJobJourneyLevel.findMany({
        where: { OR: selected.map(({ divisionId, jobKey }) => ({ divisionId, jobKey })) },
        include: { _count: { select: { lessons: true } } }, orderBy: { position: "asc" },
      });
      return selected.map(job => ({ reference: job.reference, title: job.title,
        levels: levels.filter(level => level.divisionId === job.divisionId && level.jobKey === job.jobKey)
          .map(level => ({ position: level.position, title: level.title, lessons: level._count.lessons })),
      }));
    });
  }

  async function assigned(userId: string, after?: string, level?: { reference: string; position: number }) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const { scope, joined } = await learnerAccess(db, b);
      const job = level && joined.find(item => item.reference === level.reference);
      if (level && !job) throw new AccessError("This job journey is unavailable.");
      const where = job && level ? { divisionId: job.divisionId, jobKey: job.jobKey, journeyLevel: level.position } : scope;
      const rows = await db.niceJobsAdvisorLesson.findMany({ where,
        include: { level: { select: { title: true } }, attempts: { where: { advisorId: userId }, orderBy: { attempt: "desc" }, take: 2 } }, ...pagination(after) });
      return page(db, b.company.id, rows);
    });
  }
  async function publish(userId: string, raw: unknown) {
    const { newLevelTitle, ...input } = lessonInput.parse(raw);
    if ((input.journeyLevel || newLevelTitle) && (!input.jobKey || !input.journeyLevel)) throw new NiceJobsError("Select a job and a level for this lesson.");
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      if (!adminAreas(b, input.divisionId, manage).length) throw new AccessError("You cannot assign lessons in this business area.");
      let jobTitle = input.jobKey === undefined ? "Academic Advisor" : null;
      if (input.jobKey) {
        const choices = await jobChoices(db, b, [input.divisionId], input.jobKey);
        const job = choices.find(row => row.key === input.jobKey);
        if (!job) throw new NiceJobsError("Choose a published job in this business area.");
        jobTitle = job.title;
      }
      for (const r of input.resources) if (r.kind === "file") await files.authorizeIn(db, userId, input.divisionId, r.value);
      if (input.jobKey && input.journeyLevel) {
        const key = { divisionId: input.divisionId, jobKey: input.jobKey, position: input.journeyLevel };
        if (newLevelTitle) await db.niceJobsJobJourneyLevel.createMany({ data: [{ ...key, title: newLevelTitle }], skipDuplicates: true });
        const level = await db.niceJobsJobJourneyLevel.findUnique({ where: { divisionId_jobKey_position: key } });
        if (!level || newLevelTitle && level.title !== newLevelTitle) throw new NiceJobsError("The job’s levels changed. Refresh and choose a level again.");
      }
      await db.niceJobsAdvisorLesson.create({ data: { ...input, jobTitle, authorId: userId } });
    }, { timeout: 30000 });
  }
  async function submit(userId: string, raw: unknown) {
    const input = practiceInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: input.lessonId, instructions: { not: "" }, ...(await learnerAccess(db, b)).scope }, select: { id: true } });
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
      const scope = admin ? { divisionId: { in: adminAreas(b) } } : (await learnerAccess(db, b)).scope;
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: lessonId, ...scope } });
      if (!lesson || !resources.parse(lesson.resources).some(r => r.kind === "file" && r.value === fileId)) throw new AccessError("Training file unavailable.");
      const file = await db.niceJobsContentFile.findFirst({ where: { id: fileId, organizationId: lesson.divisionId, companyId: b.company.id } });
      if (!file) throw new AccessError("Training file unavailable.");
      return file;
    });
  }
  return { management, levelsByJob, journeys, assigned, publish, submit, decide, attachment };
}
export const advisorTraining = createAdvisorTraining();
