import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { boundedRead } from "@server/services/domain/query-bounds";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { isHttpsResource } from "@server/services/security/urls";
import { createEmployeeService } from "./employee";
import { workspaceAssignments } from "./participant-lead-assignments";
import { managementDivisionIds } from "./management-scope";
import { trainingNavigation } from "./onboarding";
import { createContentFiles, lockUploader } from "./content-files";
import { validateContentFile } from "./content-validation";
import { NiceJobsError } from "./input";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { storedConfiguration } from "./programme-checklist";
import { applicationService } from "./applications";
import { formatPracticeTasks, legacyTasks, orderedFormats, practiceLimit, submissionFormats, submissionTypes, type PracticeTask, type SubmissionType } from "./advisor-lesson";
import { dayMs, EarlierLevelRequired, learnerLessonOrder, lessonPageSize, type LessonSummary } from "./lesson-progress";
import { isOriginalGroupTask, practiceRevision } from "./advisor-practice";

const resource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), title: plainText(160, 1), value: plainText(6000, 1) }),
  z.object({ kind: z.literal("link"), title: plainText(160, 1), value: z.string().trim().max(2048).refine(isHttpsResource, "Use an HTTPS resource link.") }),
  z.object({ kind: z.literal("file"), title: plainText(160, 1), value: z.string().uuid() }),
]);
const resources = z.array(resource).max(12);
const instructionsInput = z.string().transform(text => text.replace(/\r\n?/g, "\n")).pipe(plainText(practiceLimit));
const taskId = z.string().min(1).max(64);
const submissionType = z.enum(submissionTypes);
const allowedTypes = z.array(submissionType).min(1).max(submissionTypes.length)
  .refine(types => new Set(types).size === types.length, "Choose each format only once.").transform(orderedFormats);
// Older task JSON used one submissionType or omitted it for text.
const taskFormats = { submissionType: submissionType.optional(), submissionTypes: allowedTypes.optional() };
function normalizeTask<T extends { prompt: string; id?: string }>({ submissionType, submissionTypes, ...task }:
  T & { submissionType?: SubmissionType; submissionTypes?: SubmissionType[] }) {
  return { ...task, submissionTypes: submissionTypes ?? [submissionType ?? "text"] };
}
const taskList = z.array(z.object({ id: taskId, prompt: z.string().min(1).max(practiceLimit), ...taskFormats }).transform(normalizeTask));
const drafts = z.array(z.object({ id: taskId.optional(), prompt: instructionsInput.pipe(z.string().min(1)), ...taskFormats }).transform(normalizeTask));
const contentInput = z.object({ id: z.string().uuid(), instructions: instructionsInput.default(""), tasks: drafts.optional(), resources, materialIds: z.array(z.uuid()).max(30).default([]) });
function hasContent(lesson: z.infer<typeof contentInput>) {
  return (lesson.tasks ?? lesson.instructions).length > 0 || lesson.resources.length > 0 || lesson.materialIds.length > 0;
}
type StoredPractice = { instructions: string; practiceTasks: Prisma.JsonValue };
function storedTasks(lesson: StoredPractice) {
  return lesson.practiceTasks == null ? legacyTasks(lesson.instructions) : taskList.parse(lesson.practiceTasks);
}
function taskContent(input: z.infer<typeof contentInput>, previous: PracticeTask[] = []) {
  const existing = new Set(previous.map(task => task.id));
  const rows = input.tasks ?? legacyTasks(input.instructions).map(({ prompt }, index) => ({
    id: previous[index]?.id, prompt, submissionTypes: previous[index]?.submissionTypes ?? ["text" as const],
  }));
  const practiceTasks = rows.map(({ id, prompt, submissionTypes }) => {
    if (id && !existing.delete(id)) throw new NiceJobsError("This task is unavailable. Refresh the lesson before saving.");
    return { id: id ?? randomUUID(), prompt, submissionTypes };
  });
  const instructions = formatPracticeTasks(practiceTasks.map(task => task.prompt));
  if (instructions.length > practiceLimit) throw new NiceJobsError("Shorten the practice tasks before saving.");
  return { instructions, practiceTasks };
}
const lessonInput = contentInput.extend({ divisionId: z.string().min(1).max(200), jobKey: z.string().min(1).max(77).nullable().optional(),
  journeyLevel: z.number().int().positive().max(2147483647).optional(), newLevelTitle: plainText(100, 1).optional(),
  publication: z.enum(["PUBLISHED", "DRAFT"]).default("PUBLISHED"), title: plainText(200, 1) }).refine(hasContent, "Add a practice task or a lesson resource.");
const updateInput = contentInput.extend({ jobKey: z.string().min(1).max(256).optional(), title: plainText(200, 1).optional(), revision: z.string().length(64) }).refine(hasContent, "Add a practice task or a lesson resource.");
function contentRevision(lesson: StoredPractice & { resources: Prisma.JsonValue; title: string; materialIds: string[] }) {
  return createHash("sha256").update(JSON.stringify([lesson.title, lesson.instructions, lesson.practiceTasks, lesson.resources, lesson.materialIds])).digest("hex");
}
const practiceTarget = z.object({ lessonId: z.string().uuid(), taskId, attempt: z.number().int().positive(),
  practiceRevision: z.string().length(64) });
const practiceInput = practiceTarget.extend({ response: plainText(4000, 1) });
const uploadTarget = practiceTarget.extend({ uploadKey: z.uuid() });
const completeInput = uploadTarget.extend({
  response: instructionsInput.default(""),
  fileIds: z.array(z.uuid()).min(1).refine(ids => new Set(ids).size === ids.length),
});
const fileMetadata = z.object({ filename: z.string().min(1).max(180), mime: z.string().max(100) });
type PracticeUpload = { response: string; files: (z.infer<typeof fileMetadata> & { bytes: Uint8Array })[] };
const practiceFiles = { orderBy: { position: "asc" }, select: {
  fileId: true, filename: true, mime: true, submissionType: true,
} } as const;
const reviewInput = z.object({ jobKey: z.string().min(1).max(256).optional(), id: z.string().uuid(), status: z.enum(["COMPLETE", "REVISION"]), feedback: plainText(2000, 1) });
const lessonOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;
const pageSize = lessonPageSize;
type DB = Prisma.TransactionClient;
export type AdminJobScope = { jobKey: string; divisionIds: string[] };
export type LessonSelection = { jobKey: string } | { reference: string; position?: number };
type Boundary = Awaited<ReturnType<ReturnType<typeof createEmployeeService>["internal"]["boundary"]>>;
const manage = "nicejobs.orientation.manage";
const read = "nicejobs.onboarding.read";
const review = "nicejobs.ojt.review";

export class PracticeUploadExpired extends NiceJobsError {
  constructor() { super("An attachment expired or is unavailable. Retry to upload the files again."); }
}

export function createAdvisorTraining(client: PrismaClient = prisma, files = createContentFiles(client)) {
  const employee = createEmployeeService(client).internal;

  function adminAreas(b: Boundary, divisionId?: string, permission = read) {
    return managementDivisionIds(b.ctx, b.company.id, divisionId, read, permission);
  }

  function trainingMaterials(role?: import("./admin-posting").PostingRole) {
    return (role?.resources ?? []).filter(item => item.category === "Training material")
      .map(({ id, title, kind }) => ({ id, title, kind }));
  }

  function checkMaterials(ids: string[], choices: { id: string }[] = []) {
    if (new Set(ids).size !== ids.length || ids.some(id => !choices.some(item => item.id === id)))
      throw new NiceJobsError("Choose training materials from this job. Refresh if the job has changed.");
  }

  async function publishedJobs(db: DB, b: Boundary, divisionIds: string[], jobKey?: string) {
    const versions = await db.niceJobsVersion.findMany({
      where: { publishedAt: { not: null }, publishedFor: { is: { companyId: b.company.id, productId: b.product.id,
        status: "PUBLISHED", ...(jobKey && { code: jobKey.split("/")[0] }) } },
        areas: { some: { divisionId: { in: divisionIds }, division: { status: "ACTIVE" } } } },
      select: { id: true, title: true, configuration: true, template: { select: { code: true } },
        areas: { where: { divisionId: { in: divisionIds }, division: { status: "ACTIVE" } }, select: { divisionId: true } } },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    });
    return versions.flatMap(version => {
      const areas = version.areas.map(area => area.divisionId);
      const roles = storedConfiguration(version.configuration)?.posting?.roles;
      return roles?.length ? roles.map(role => ({ versionId: version.id, key: journeyJobKey(version.template.code, role.id), title: role.title, areas, materials: trainingMaterials(role) }))
        : [{ versionId: version.id, key: version.template.code, title: version.title, areas, materials: [] }];
    });
  }

  async function trainingPostings(userId: string, divisionId?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const readable = adminAreas(b, divisionId);
      const reviewers = new Set(adminAreas(b, divisionId, review));
      const jobs = await publishedJobs(db, b, readable);
      return jobs.map(({ key, title, areas, versionId }) => ({
        key, title, areas, versionId, canReview: areas.some(id => reviewers.has(id)),
      }));
    });
  }

  async function jobChoices(db: DB, b: Boundary, divisionIds: string[], jobKey?: string) {
    const choices = await publishedJobs(db, b, divisionIds, jobKey);
    // Participants keep learning against the accepted role when hiring pauses or a new version replaces it.
    const earlier = await db.niceJobsApplication.findMany({
      where: { companyId: b.company.id, divisionId: { in: divisionIds }, status: "OFFER_ACCEPTED",
        offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
        area: { division: { status: "ACTIVE" }, version: { publishedAt: { not: null },
          template: { productId: b.product.id, status: { not: "ARCHIVED" }, ...(jobKey && { code: jobKey.split("/")[0] }) },
          NOT: { publishedFor: { is: { status: "PUBLISHED" } } } } } },
      distinct: ["versionId", "divisionId", "postingRoleId"], orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: { divisionId: true, postingRoleId: true, area: { select: { version: { select: {
        id: true, title: true, configuration: true, template: { select: { code: true } },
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
        choices.push({ versionId: version.id, key, title: role?.title ?? version.title, areas: [row.divisionId], materials: trainingMaterials(role) });
      }
    }
    return choices;
  }

  async function learnerAccess(db: DB, b: Boundary, unlockedKey?: string) {
    const assignments = await workspaceAssignments(db, employee, b);
    let learning: LessonSummary | undefined;
    const jobs: Prisma.NiceJobsAdvisorLessonWhereInput[] = assignments.map(row => ({ divisionId: row.divisionId, jobKey: row.version.template.code, journeyLevel: null }));
    const joined: { divisionId: string; jobKey: string; reference: string; title: string }[] = [];
    const participantAreas = managementDivisionIds(b.ctx, b.company.id, undefined, "nicejobs.application.self", "organization.read");
    const areas = new Set([...participantAreas, ...assignments.map(row => row.divisionId)]);
    const jobAreas = new Set(assignments.filter(row => row.version.template.code === unlockedKey).map(row => row.divisionId));
    const registrationArea = b.product.division!.id;
    if (participantAreas.includes(registrationArea)) {
      if (unlockedKey) {
        const job = await applicationService.internal.unlockedJob(db, b, unlockedKey).catch(error => {
          if (error instanceof EarlierLevelRequired) return "blocked" as const;
          throw error;
        });
        if (job === "blocked") return { scope: { id: { in: [] as string[] } }, joined, jobAreas: [], learning };
        if (job) {
          learning = job.learning;
          for (const area of job.areas) jobAreas.add(area.divisionId);
          jobs.push({ jobKey: unlockedKey, divisionId: { in: job.areas.map(area => area.divisionId) } });
        }
      }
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
        if (jobKey === unlockedKey) jobAreas.add(row.divisionId);
        joined.push({ reference: row.reference, divisionId: row.divisionId, jobKey, title: role ? role.title : version.title });
      }
    }
    const scope: Prisma.NiceJobsAdvisorLessonWhereInput = { publication: "PUBLISHED", division: { status: "ACTIVE" }, OR: [{ divisionId: { in: [...areas] }, jobKey: null }, ...jobs] };
    return { scope, joined, jobAreas: [...jobAreas], learning };
  }

  function pagination(after?: string) {
    return { orderBy: [...lessonOrder], take: pageSize + 1, ...(after && z.string().uuid().safeParse(after).success ? { cursor: { id: after }, skip: 1 } : {}) };
  }
  async function page<T extends StoredPractice & { id: string; divisionId: string; resources: Prisma.JsonValue }>(db: Prisma.TransactionClient, companyId: string, rows: T[]) {
    const lessons = rows.slice(0, pageSize).map(({ resources: stored, practiceTasks, ...row }) => ({
      ...row, practiceTasks: storedTasks({ instructions: row.instructions, practiceTasks }), resources: resources.parse(stored),
    }));
    const ids = lessons.flatMap(row => row.resources.filter(r => r.kind === "file").map(r => r.value));
    const files = ids.length ? await db.niceJobsContentFile.findMany({ where: { companyId, id: { in: ids },
      organizationId: { in: lessons.map(row => row.divisionId) } }, select: { id: true, organizationId: true, mediaType: true } }) : [];
    const byId = new Map(files.map(file => [file.id, file]));
    return { lessons: lessons.map(row => ({ ...row, resources: row.resources.map(r => {
      const file = r.kind === "file" ? byId.get(r.value) : undefined;
      return file?.organizationId === row.divisionId ? { ...r, mediaType: file.mediaType } : r;
    }) })), next: rows.length > pageSize ? rows[pageSize - 1].id : undefined };
  }

  async function jobSummary(userId: string, scope: AdminJobScope & { versionId: string }) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const permitted = (permission: string) => adminAreas(b, undefined, permission).filter(id => scope.divisionIds.includes(id));
      const readable = permitted(read);
      const reviewers = permitted(review);
      const lesson = { jobKey: scope.jobKey, division: { status: "ACTIVE" } } as const;
      const owner = b.ctx.isNiceJobsOwner;
      const job = { companyId: b.company.id, jobKey: scope.jobKey, divisionId: { in: scope.divisionIds } };
      const [lessons, sessions, reviews, admissions, bonuses] = await Promise.all([
        readable.length ? db.niceJobsAdvisorLesson.count({ where: { ...lesson, divisionId: { in: readable } } }) : null,
        readable.length ? db.niceJobsTrainingSession.count({ where: { ...lesson, versionId: scope.versionId,
          divisionId: { in: readable }, status: "SCHEDULED", endsAt: { gte: new Date() } } }) : null,
        reviewers.length ? db.niceJobsAdvisorPractice.count({ where: { status: "SUBMITTED", advisor: { personId: { not: b.personId } },
          lesson: { ...lesson, divisionId: { in: reviewers } } } }) : null,
        owner ? db.niceJobsLevelLead.count({ where: { ...job, admissionStatus: "REQUESTED", personId: { not: b.personId } } }) : null,
        owner ? db.niceJobsJobMilestone.count({ where: { ...job, active: true } }) : null,
      ]);
      return { lessons, sessions, reviews, admissions, bonuses };
    });
  }

  async function management(userId: string, divisionId?: string, after?: string, composing = false,
    reviews: { search?: string; status?: string; after?: string; history?: string } = {}, scope?: AdminJobScope | "general") {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const jobKey = scope === "general" ? null : scope?.jobKey;
      const permitted = (permission: string) => adminAreas(b, divisionId, permission)
        .filter(id => !scope || scope === "general" || scope.divisionIds.includes(id));
      const areas = permitted(read);
      const editors = permitted(manage);
      const reviewers = permitted(review);
      const rows = await db.niceJobsAdvisorLesson.findMany({ where: { jobKey, divisionId: { in: areas }, division: { status: "ACTIVE" } },
        include: { division: { select: { name: true } }, level: { select: { title: true } } }, ...pagination(after), orderBy: learnerLessonOrder });
      const search = reviews.search?.trim().slice(0, 120);
      const match = { contains: search, mode: "insensitive" as const };
      const status = ["ALL", "COMPLETE", "REVISION"].includes(reviews.status ?? "") ? reviews.status : "SUBMITTED";
      const reviewAccess: Prisma.NiceJobsAdvisorPracticeWhereInput = {
        lesson: { jobKey, divisionId: { in: reviewers }, division: { status: "ACTIVE" } }, advisor: { personId: { not: b.personId } },
      };
      const history = reviews.history && z.uuid().safeParse(reviews.history).success
        ? await db.niceJobsAdvisorPractice.findFirst({ where: { ...reviewAccess, id: reviews.history },
          select: { lessonId: true, taskId: true, advisorId: true } }) : undefined;
      const reviewScope: Prisma.NiceJobsAdvisorPracticeWhereInput = {
        ...reviewAccess, ...(reviews.history && (history ?? { id: { in: [] } })),
        ...(search && { OR: [{ lesson: { title: match } }, { lesson: { jobTitle: match } },
          { advisor: { person: { displayName: match } } }, { instructionsSnapshot: match }, { response: match }, { feedback: match }] }),
      };
      const reviewCounts = reviews.status && reviewers.length ? await db.niceJobsAdvisorPractice.groupBy({
        by: ["status"], where: reviewScope, _count: true,
      }) : [];
      const pending = await db.niceJobsAdvisorPractice.findMany({
        where: { ...reviewScope, ...(status !== "ALL" && { status }) },
        include: { files: practiceFiles, lesson: { select: { title: true, jobTitle: true } },
          reviewer: { select: { person: { select: { displayName: true } } } },
          advisor: { select: { person: { select: { displayName: true } } } } },
        orderBy: [{ createdAt: status === "SUBMITTED" ? "asc" : "desc" }, { id: "asc" }], take: 21,
        ...(reviews.after && z.uuid().safeParse(reviews.after).success && { cursor: { id: reviews.after }, skip: 1 }),
      });
      const editableRows = rows.map(row => ({ ...row, revision: contentRevision(row) }));
      return { ...await page(db, b.company.id, editableRows), reviewCounts, pending: pending.slice(0, 20), reviewNext: pending.length > 20 ? pending[19].id : undefined, canReview: reviewers.length > 0,
        levels: composing && editors.length ? await db.niceJobsJobJourneyLevel.findMany({
          where: { jobKey: jobKey ?? undefined, divisionId: { in: editors } }, orderBy: { position: "asc" },
        }) : [],
        jobs: jobKey !== null && (composing || rows.some(row => row.materialIds.length)) && areas.length
          ? (await jobChoices(db, b, composing ? editors : areas, jobKey)).filter(job => !jobKey || job.key === jobKey) : [],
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
        key: job.key, title: job.title, materials: job.materials,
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
        include: { _count: { select: { lessons: { where: { publication: "PUBLISHED" } } } } }, orderBy: { position: "asc" },
      });
      return selected.map(job => ({ reference: job.reference, title: job.title,
        levels: levels.filter(level => level.divisionId === job.divisionId && level.jobKey === job.jobKey)
          .map(level => ({ position: level.position, title: level.title, lessons: level._count.lessons })),
      }));
    });
  }

  async function assigned(userId: string, after?: string, level?: LessonSelection, focusLesson?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const { scope, joined, jobAreas, learning } = await learnerAccess(db, b, level && "jobKey" in level ? level.jobKey : undefined);
      let where: Prisma.NiceJobsAdvisorLessonWhereInput = scope;
      if (level && "jobKey" in level) {
        // Shared lessons must match both the participant’s permissions and this job’s area.
        where = { AND: [scope, { OR: [{ jobKey: level.jobKey }, { jobKey: null, divisionId: { in: jobAreas } }] }] };
      } else if (level) {
        const job = joined.find(item => item.reference === level.reference);
        if (!job) throw new AccessError("This job journey is unavailable.");
        where = { AND: [scope, { divisionId: job.divisionId, jobKey: job.jobKey, journeyLevel: level.position }] };
      }
      // Only titles cross the lock. Resolve pagination against the outline so
      // a hand-written cursor cannot skip the current lesson or reveal a body.
      const unopened = learning?.needsStart || learning?.expired;
      const outline = level && "jobKey" in level && learning?.total
        ? await boundedRead(take => db.niceJobsAdvisorLesson.findMany({
          where: unopened ? { AND: [where, { jobKey: level.jobKey }] } : where,
          select: { id: true, title: true, jobKey: true }, orderBy: learnerLessonOrder, take,
        })) : undefined;
      const focus = focusLesson && outline ? outline.findIndex(row => row.id === focusLesson) : -1;
      const start = focus >= 0 ? Math.floor(focus / pageSize) * pageSize : outline && after ? outline.findIndex(row => row.id === after) + 1 : 0;
      const unlocked = new Set(learning?.unlockedIds);
      const visible = outline?.slice(start, start + pageSize).filter(row => !row.jobKey || unlocked.has(row.id));
      const rows = unopened || visible?.length === 0 ? [] : await db.niceJobsAdvisorLesson.findMany({
        where: visible ? { AND: [where, { id: { in: visible.map(row => row.id) } }] } : where,
        include: { progress: { where: { advisorId: userId } }, level: { select: { title: true } }, attempts: { where: { advisorId: userId }, include: { files: practiceFiles }, orderBy: [{ attempt: "desc" }, { id: "asc" }] } },
        ...(!outline && pagination(after)),
        ...(level && ("jobKey" in level || level.position === undefined) && { orderBy: learnerLessonOrder }) });
      // Older training views can select lessons from several jobs at once.
      // Apply each published job's locks there as well.
      const plan = !outline && rows.some(row => row.jobKey) ? await applicationService.internal.studyPlan(db, b) : undefined;
      const allowed = !plan ? rows : rows.filter(row => {
        const study = row.jobKey && plan.studies.get(row.jobKey);
        return !study || !study.blockedBy && !study.learning.expired && !study.learning.needsStart &&
          study.learning.unlockedIds.includes(row.id);
      });
      return { ...await page(db, b.company.id, allowed), learning, outline };
    });
  }
  async function publish(userId: string, raw: unknown) {
    const { newLevelTitle, tasks, ...input } = lessonInput.parse(raw);
    const content = taskContent({ ...input, tasks });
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
        checkMaterials(input.materialIds, job.materials);
      } else checkMaterials(input.materialIds);
      for (const r of input.resources) if (r.kind === "file") await files.authorizeIn(db, userId, input.divisionId, r.value);
      if (input.jobKey && input.journeyLevel) {
        const key = { divisionId: input.divisionId, jobKey: input.jobKey, position: input.journeyLevel };
        if (newLevelTitle) await db.niceJobsJobJourneyLevel.createMany({ data: [{ ...key, title: newLevelTitle }], skipDuplicates: true });
        const level = await db.niceJobsJobJourneyLevel.findUnique({ where: { divisionId_jobKey_position: key } });
        if (!level || newLevelTitle && level.title !== newLevelTitle) throw new NiceJobsError("The job’s levels changed. Refresh and choose a level again.");
      }
      await db.niceJobsAdvisorLesson.create({ data: { ...input, ...content, jobTitle, authorId: userId, publishedAt: input.publication === "PUBLISHED" ? new Date() : null } });
    }, { timeout: 30000 });
  }
  async function updateContent(userId: string, raw: unknown) {
    const input = updateInput.parse(raw);
    const { id, revision, resources: items } = input;
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({
        where: { id, jobKey: input.jobKey, divisionId: { in: adminAreas(b, undefined, manage) }, division: { status: "ACTIVE" } },
        select: { divisionId: true, title: true, jobKey: true, materialIds: true, resources: true, instructions: true, practiceTasks: true },
      });
      if (!lesson) throw new AccessError("You cannot edit this lesson.");
      if (contentRevision(lesson) !== revision || !Array.isArray(lesson.resources)) {
        throw new NiceJobsError("This lesson changed. Refresh before editing it again.");
      }
      if (input.materialIds.length) {
        const job = lesson.jobKey && (await jobChoices(db, b, [lesson.divisionId], lesson.jobKey)).find(item => item.key === lesson.jobKey);
        checkMaterials(input.materialIds, job ? job.materials : []);
      }
      const content = taskContent(input, storedTasks(lesson));
      const attached = new Set(resources.parse(lesson.resources).filter(item => item.kind === "file").map(item => item.value));
      for (const item of items) if (item.kind === "file" && !attached.has(item.value)) {
        await files.authorizeIn(db, userId, lesson.divisionId, item.value);
      }
      const changed = await db.niceJobsAdvisorLesson.updateMany({
        where: { id, divisionId: lesson.divisionId, title: lesson.title, materialIds: { equals: lesson.materialIds }, instructions: lesson.instructions,
          practiceTasks: { equals: lesson.practiceTasks ?? Prisma.DbNull }, resources: { equals: lesson.resources } },
        data: { ...content, title: input.title, resources: items, materialIds: input.materialIds },
      });
      if (!changed.count) throw new NiceJobsError("This lesson changed. Refresh before saving again.");
    }, { timeout: 30000 });
  }
  async function organize(userId: string, raw: unknown) {
    const { id, revision, action, jobKey } = z.object({ jobKey: z.string().min(1).max(256).optional(), id: z.uuid(), revision: z.number().int().nonnegative(),
      action: z.enum(["up", "down", "PUBLISHED", "DRAFT", "ARCHIVED"]) }).parse(raw);
    await client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const row = await db.niceJobsAdvisorLesson.findFirst({
        where: { id, jobKey, divisionId: { in: adminAreas(b, undefined, manage) }, division: { status: "ACTIVE" } },
      });
      if (!row) throw new AccessError("You cannot manage this lesson.");
      const stale = "The lesson list changed. Refresh and try again.";
      if (revision !== row.managementRevision) throw new NiceJobsError(stale);
      if (action !== "up" && action !== "down") {
        const changed = await db.niceJobsAdvisorLesson.updateMany({
          where: { id, managementRevision: revision, publication: { not: action } },
          data: { publication: action, publishedAt: action === "PUBLISHED" ? new Date() : null, managementRevision: { increment: 1 } },
        });
        if (!changed.count) throw new NiceJobsError(stale);
        return;
      }
      const siblings = await boundedRead(take => db.niceJobsAdvisorLesson.findMany({
        where: { divisionId: row.divisionId, jobKey: row.jobKey, publication: { not: "ARCHIVED" } },
        orderBy: learnerLessonOrder, select: { id: true, managementRevision: true, sortOrder: true }, take,
      }));
      const from = siblings.findIndex(item => item.id === id);
      const to = from + (action === "up" ? -1 : 1);
      if (from < 0 || !siblings[to]) throw new NiceJobsError("This lesson is already at the edge of its job list.");
      [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
      for (const [index, item] of siblings.entries()) {
        const sortOrder = index - siblings.length;
        if (sortOrder === item.sortOrder) continue;
        const updated = await db.niceJobsAdvisorLesson.updateMany({
          where: { id: item.id, managementRevision: item.managementRevision }, data: { sortOrder, managementRevision: { increment: 1 } },
        });
        if (!updated.count) throw new NiceJobsError(stale);
      }
    }, { isolationLevel: "Serializable", timeout: 30000 });
  }

  async function openTimedLesson(userId: string, lessonId: string, expected: number) {
    z.uuid().parse(lessonId);
    await client.$transaction(async db => {
      await lockUploader(db, userId);
      const b = await employee.boundary(db, userId);
      const lesson = await db.niceJobsAdvisorLesson.findUnique({ where: { id: lessonId }, select: { jobKey: true } });
      const jobKey = lesson?.jobKey;
      if (!jobKey) throw new AccessError("This job lesson is unavailable.");
      const { learning } = await learnerAccess(db, b, jobKey);
      if (!learning) throw new AccessError("Unlock this level to open its lessons.");
      if (lessonId !== learning.unlockedIds[0]) throw new AccessError("Open the first lesson to begin this level.");
      // A second tab may have opened the same level while this request waited.
      // Reuse that attempt and never extend its deadline.
      if (!learning.expired && learning.attempt === expected + 1) return;
      if (learning.attempt !== expected || !learning.needsStart && !learning.expired)
        throw new NiceJobsError("This level has changed. Refresh to continue.");
      const startedAt = new Date();
      const deadlineAt = learning.days ? new Date(startedAt.getTime() + learning.days * dayMs) : null;
      const data = { startedAt, deadlineAt, attempt: expected + 1 };
      await db.niceJobsLevelStudy.upsert({ where: { advisorId_jobKey: { advisorId: userId, jobKey } },
        create: { advisorId: userId, jobKey, ...data }, update: data });
      await db.niceJobsLessonProgress.upsert({ where: { advisorId_lessonId: { advisorId: userId, lessonId } },
        create: { advisorId: userId, lessonId, lastOpenedAt: startedAt }, update: { lastOpenedAt: startedAt } });
    }, { timeout: 30000 });
  }

  async function lessonAccess(db: DB, b: Boundary, lessonId: string) {
    const lesson = await db.niceJobsAdvisorLesson.findUnique({ where: { id: lessonId }, select: { jobKey: true } });
    const access = await learnerAccess(db, b, lesson?.jobKey ?? undefined);
    if (access.learning?.expired || access.learning?.needsStart) throw new AccessError("Open a lesson from the level page to begin.");
    if (access.learning && !access.learning.unlockedIds.includes(lessonId))
      throw new AccessError("Complete the previous lesson to unlock this one.");
    return access;
  }

  async function recordLesson(userId: string, lessonId: string, complete: boolean, cycle: number) {
    z.uuid().parse(lessonId);
    await client.$transaction(async db => {
      await lockUploader(db, userId);
      const b = await employee.boundary(db, userId);
      const { scope, learning } = await lessonAccess(db, b, lessonId);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: lessonId, AND: [scope] },
        select: { instructions: true, practiceTasks: true } });
      if (!lesson) throw new AccessError("This lesson is unavailable for your account.");
      if ((learning?.attempt ?? 0) !== cycle) throw new NiceJobsError("Refresh to open your current level attempt.");
      if (complete && storedTasks(lesson).length) throw new NiceJobsError("Complete the practice tasks for admin review.");
      const now = new Date();
      if (learning?.deadline && now >= learning.deadline) {
        if (!complete) return;
        throw new NiceJobsError("Your deadline has passed. Refresh to check your level.");
      }
      const data = { lastOpenedAt: now, ...(complete && { completedAt: now }) };
      await db.niceJobsLessonProgress.upsert({ where: { advisorId_lessonId: { advisorId: userId, lessonId } },
        create: { advisorId: userId, lessonId, ...data }, update: data });
    }, { timeout: 30000 });
  }

  async function lessonScope(db: DB, b: Boundary, lessonId: string) {
    // Derive the job from the stored lesson for every file download and practice submission.
    return (await lessonAccess(db, b, lessonId)).scope;
  }
  async function submission(db: DB, b: Boundary, userId: string, input: z.infer<typeof practiceTarget>, uploadKey?: string) {
    const { scope, learning } = await lessonAccess(db, b, input.lessonId);
    const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: input.lessonId, AND: [scope] },
      select: { id: true, instructions: true, practiceTasks: true } });
    if (!lesson) throw new AccessError("This lesson is unavailable for your account.");
    const tasks = storedTasks(lesson);
    const index = tasks.findIndex(task => task.id === input.taskId);
    const owner = { lessonId: lesson.id, advisorId: userId };
    const prior = await db.niceJobsAdvisorPractice.findFirst({ where: { ...owner, taskId: input.taskId },
      include: { files: { orderBy: { position: "asc" } } }, orderBy: { attempt: "desc" } });
    const since = learning && learning.attempt > 1 ? learning.startedAt : undefined;
    const last = since && prior && prior.createdAt < since ? null : prior;
    if (!last && index < 0) throw new AccessError("This practice task is unavailable.");
    if (!last && isOriginalGroupTask(input.taskId) &&
      await db.niceJobsAdvisorPractice.findFirst({ where: { ...owner, taskId: "legacy", ...(since && { createdAt: { gte: since } }) }, select: { id: true } })) {
      throw new NiceJobsError("Your previous lesson response already covers this task.");
    }
    // Revisions can use any of the original choices, even after the task is changed or removed.
    const instructionsSnapshot = last?.instructionsSnapshot ?? tasks[index].prompt;
    const allowedTypesSnapshot = last ? allowedTypes.parse(last.allowedTypesSnapshot) : tasks[index].submissionTypes;
    if (input.practiceRevision !== practiceRevision(input.taskId, instructionsSnapshot, allowedTypesSnapshot, learning?.attempt)) {
      throw new NiceJobsError("This task changed while you were writing. Copy your draft, then refresh the lesson to review the new task.");
    }
    if (uploadKey && !allowedTypesSnapshot.some(type => type !== "text")) throw new NiceJobsError("This task requires a text response.");
    if (!uploadKey && !allowedTypesSnapshot.includes("text")) throw new NiceJobsError("Upload the requested file for this task.");
    const retry = uploadKey && last?.attempt === input.attempt && last.uploadKey === uploadKey ? last : null;
    if (!retry && learning?.deadline && new Date() >= learning.deadline) throw new NiceJobsError("Your time is up. Refresh to check your level.");
    if (!retry && (input.attempt !== (prior?.attempt ?? 0) + 1 || last && last.status !== "REVISION")) {
      throw new NiceJobsError("Your practice status changed. Refresh this lesson to see the latest response.");
    }
    return { retry, data: { ...owner, taskId: input.taskId, taskNumber: last ? last.taskNumber : index + 1,
      attempt: input.attempt, instructionsSnapshot, allowedTypesSnapshot } };
  }

  async function submit(userId: string, raw: unknown) {
    const input = practiceInput.parse(raw);
    return client.$transaction(async db => {
      await lockUploader(db, userId);
      const b = await employee.boundary(db, userId);
      const { data } = await submission(db, b, userId, input);
      await db.niceJobsAdvisorPractice.create({ data: { ...data, submittedTypes: ["text"], response: input.response } });
    });
  }

  async function validateAttachment(part: PracticeUpload["files"][number], allowed: SubmissionType[]) {
    const { filename, mime } = fileMetadata.parse(part);
    const file = await validateContentFile(filename, mime, part.bytes, "practice");
    const mediaType = file.mediaType === "PDF" ? "DOCUMENT" : file.mediaType;
    const fileTypes = allowed.filter(type => type !== "text");
    const type = fileTypes.find(type => submissionFormats[type].mediaType === mediaType);
    if (!type) throw new NiceJobsError("This task requires " + fileTypes.map(type => submissionFormats[type].hint).join(" or ") + ".");
    const digest = createHash("sha256").update(part.bytes).digest("hex");
    return { fileId: randomUUID(), submissionType: type, digest, ...file };
  }

  // Each file is a separate bounded request. No review is visible until completeUpload commits.
  async function stageFile(userId: string, raw: unknown, read: () => Promise<Uint8Array>) {
    const input = uploadTarget.parse(raw);
    const metadata = fileMetadata.parse(raw);
    const before = await readTransaction(client, async db =>
      submission(db, await employee.boundary(db, userId), userId, input, input.uploadKey));
    if (before.retry) throw new NiceJobsError("This response is already submitted.");
    const bytes = await read();
    const file = await validateAttachment({ ...metadata, bytes }, before.data.allowedTypesSnapshot);
    const { fileId, submissionType, digest, filename, mime } = file;
    const owner = { advisorId: userId, ...input };
    const prior = (db: DB) => db.niceJobsPracticeUpload.findUnique({
      where: { advisorId_uploadKey: { advisorId: userId, uploadKey: input.uploadKey } },
    });
    async function reuse(row: NonNullable<Awaited<ReturnType<typeof prior>>>) {
      if (row.lessonId !== input.lessonId || row.taskId !== input.taskId || row.attempt !== input.attempt ||
          row.practiceRevision !== input.practiceRevision || row.expiresAt <= new Date() ||
          row.digest !== digest || row.filename !== filename || row.submissionType !== submissionType) {
        throw new NiceJobsError("This upload changed or expired. Remove the file and add it again.");
      }
      await files.storage.verify({ id: row.fileId, bytes: row.bytes, digest });
      return { id: row.fileId };
    }
    const previous = await prior(client);
    if (previous) return reuse(previous);
    await files.storage.write(fileId, bytes);
    let existing;
    try {
      existing = await client.$transaction(async db => {
        const b = await employee.boundary(db, userId);
        await lockUploader(db, userId);
        const { retry } = await submission(db, b, userId, input, input.uploadKey);
        if (retry) throw new NiceJobsError("This response is already submitted.");
        const staged = await prior(db);
        if (staged) return staged;
        await db.niceJobsPracticeUpload.create({ data: { ...owner, companyId: b.company.id, fileId, filename, mime,
          submissionType, digest, bytes: file.bytes, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
        return null;
      }, { timeout: 20000 });
    } catch (error) {
      // An ambiguous commit may already have been picked up by a concurrent finalization.
      if (!await client.niceJobsPracticeUpload.findUnique({ where: { fileId } }) &&
          !await client.niceJobsAdvisorPracticeFile.findUnique({ where: { fileId } })) await files.storage.rollback(fileId);
      throw error;
    }
    if (existing) {
      await files.storage.rollback(fileId);
      return reuse(existing);
    }
    return { id: fileId };
  }

  async function completeUpload(userId: string, raw: unknown) {
    const { fileIds, response, ...input } = completeInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      await lockUploader(db, userId);
      const { data, retry } = await submission(db, b, userId, input, input.uploadKey);
      if (retry) {
        if (retry.response !== response || fileIds.length !== retry.files.length ||
            retry.files.some((file, index) => file.fileId !== fileIds[index])) {
          throw new NiceJobsError("This attempt was already submitted. Refresh the lesson to see the saved response.");
        }
        return { id: retry.id };
      }
      if (response && !data.allowedTypesSnapshot.includes("text")) throw new NiceJobsError("This task does not allow a written response.");
      const where = { fileId: { in: fileIds }, companyId: b.company.id, advisorId: userId, lessonId: input.lessonId,
        taskId: input.taskId, attempt: input.attempt, practiceRevision: input.practiceRevision, expiresAt: { gt: new Date() } };
      const staged = await db.niceJobsPracticeUpload.findMany({ where });
      const byId = new Map(staged.map(row => [row.fileId, row]));
      const attachments = fileIds.map((fileId, position) => {
        const file = byId.get(fileId);
        if (!file || !data.allowedTypesSnapshot.includes(submissionType.parse(file.submissionType))) {
          throw new PracticeUploadExpired();
        }
        return { fileId, position, submissionType: file.submissionType, filename: file.filename,
          mime: file.mime, bytes: file.bytes, digest: file.digest };
      });
      // Claim every attachment and create the review in the same transaction.
      const claimed = await db.niceJobsPracticeUpload.deleteMany({ where });
      if (claimed.count !== fileIds.length) throw new PracticeUploadExpired();
      const submittedTypes = orderedFormats([...attachments.map(file => file.submissionType), ...(response ? ["text"] : [])]);
      return db.niceJobsAdvisorPractice.create({ data: { ...data, submittedTypes, response, uploadKey: input.uploadKey,
        files: { createMany: { data: attachments } } }, select: { id: true } });
    }, { timeout: 20000 });
  }

  // The original single-file endpoint shares all validation, storage and retry rules.
  async function submitFile(userId: string, raw: unknown, read: () => Promise<Uint8Array>) {
    const metadata = fileMetadata.parse(raw);
    const result = await submitFiles(userId, raw, async () => ({ response: "", files: [{ ...metadata, bytes: await read() }] }));
    return result.files[0];
  }

  async function submitFiles(userId: string, raw: unknown, read: () => Promise<PracticeUpload>) {
    const input = uploadTarget.parse(raw);
    const before = await readTransaction(client, async db =>
      submission(db, await employee.boundary(db, userId), userId, input, input.uploadKey));
    const upload = await read();
    const response = instructionsInput.parse(upload.response);
    const allowed = before.data.allowedTypesSnapshot;
    if (response && !allowed.includes("text")) throw new NiceJobsError("This task does not allow a written response.");
    if (!upload.files.length) throw new NiceJobsError("Attach at least one file.");
    // Validate the whole response before writing any private objects.
    const parts: Awaited<ReturnType<typeof validateAttachment>>[] = [];
    for (const part of upload.files) parts.push(await validateAttachment(part, allowed));
    const types = [...parts.map(file => file.submissionType), ...(response ? ["text"] : [])];
    const result = (id: string, ids: string[]) => ({ id, files: parts.map((file, i) => ({
      id: ids[i], filename: file.filename, bytes: file.bytes, mime: file.mime, mediaType: file.mediaType,
    })) });
    async function reuse(existing: NonNullable<typeof before.retry>) {
      // Match each saved attachment only once, even for identical names and contents.
      const identity = (file: { submissionType: string; filename: string; digest: string }) =>
        JSON.stringify([file.submissionType, file.filename, file.digest]);
      const available = new Map<string, string[]>();
      for (const file of [...existing.files].reverse()) {
        const key = identity(file);
        const ids = available.get(key) ?? [];
        ids.push(file.fileId);
        available.set(key, ids);
      }
      const conflict = "This attempt was already submitted. Refresh the lesson to see the saved response.";
      if (response !== existing.response || existing.files.length !== parts.length) throw new NiceJobsError(conflict);
      const ids = parts.map(file => {
        const id = available.get(identity(file))?.pop();
        if (!id) throw new NiceJobsError(conflict);
        return id;
      });
      for (const [i, file] of parts.entries()) {
        await files.storage.verify({ id: ids[i], bytes: file.bytes, digest: file.digest });
      }
      return result(existing.id, ids);
    }
    if (before.retry) return reuse(before.retry);

    const written: string[] = [];
    async function discard() {
      for (let i = 0; i < written.length; i += 8) {
        await Promise.allSettled(written.slice(i, i + 8).map(id => files.storage.rollback(id)));
      }
    }
    let saved;
    try {
      for (const [i, part] of parts.entries()) {
        await files.storage.write(part.fileId, upload.files[i].bytes);
        written.push(part.fileId);
      }
      saved = await client.$transaction(async db => {
        const b = await employee.boundary(db, userId);
        await lockUploader(db, userId);
        const { retry, data } = await submission(db, b, userId, input, input.uploadKey);
        if (retry) return { retry };
        return db.niceJobsAdvisorPractice.create({ data: { ...data, submittedTypes: orderedFormats(types), response,
          uploadKey: input.uploadKey, files: { createMany: { data: parts.map(({ fileId, submissionType, filename, mime, bytes, digest }, position) =>
            ({ fileId, position, submissionType, filename, mime, bytes, digest })) } } }, select: { id: true } });
      }, { timeout: 20000 });
    } catch (error) {
      // A failed commit acknowledgement must never remove files linked to a saved attempt.
      if (written.length && !await client.niceJobsAdvisorPracticeFile.findFirst({
        where: { fileId: { in: written } }, select: { fileId: true },
      })) await discard();
      throw error;
    }
    if ("retry" in saved) {
      await discard();
      return reuse(saved.retry);
    }
    return result(saved.id, written);
  }

  async function practiceAttachment(userId: string, attemptId: string, fileId: string, admin: boolean) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const row = await db.niceJobsAdvisorPracticeFile.findFirst({
        where: { attemptId, fileId, attempt: admin
          ? { lesson: { divisionId: { in: adminAreas(b, undefined, review) }, division: { status: "ACTIVE" } }, advisor: { personId: { not: b.personId } } }
          : { advisorId: userId } },
        include: { attempt: { select: { lessonId: true } } },
      });
      if (!row) throw new AccessError("Practice file unavailable.");
      if (!admin && !await db.niceJobsAdvisorLesson.findFirst({
        where: { id: row.attempt.lessonId, ...await lessonScope(db, b, row.attempt.lessonId) }, select: { id: true },
      })) throw new AccessError("Practice file unavailable.");
      return { id: fileId, filename: row.filename, bytes: row.bytes, digest: row.digest, mime: row.mime,
        mediaType: row.mime === "application/pdf" ? "PDF" : submissionFormats[submissionType.parse(row.submissionType)].mediaType };
    });
  }
  async function decide(userId: string, raw: unknown) {
    const input = reviewInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const changed = await db.niceJobsAdvisorPractice.updateMany({
        where: { id: input.id, status: "SUBMITTED", advisor: { personId: { not: b.personId } }, lesson: { jobKey: input.jobKey, divisionId: { in: adminAreas(b, undefined, review) } } },
        data: { status: input.status, feedback: input.feedback, reviewerId: userId, reviewedAt: new Date() },
      });
      if (!changed.count) throw new NiceJobsError("This response is no longer available for review. Refresh the review queue.");
    });
  }
  async function attachment(userId: string, lessonId: string, fileId: string, admin: boolean) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const scope = admin ? { divisionId: { in: adminAreas(b) } } : await lessonScope(db, b, lessonId);
      const lesson = await db.niceJobsAdvisorLesson.findFirst({ where: { id: lessonId, ...scope } });
      if (!lesson || !resources.parse(lesson.resources).some(r => r.kind === "file" && r.value === fileId)) throw new AccessError("Training file unavailable.");
      const file = await db.niceJobsContentFile.findFirst({ where: { id: fileId, organizationId: lesson.divisionId, companyId: b.company.id } });
      if (!file) throw new AccessError("Training file unavailable.");
      return file;
    });
  }
  return { trainingPostings, jobSummary, management, levelsByJob, journeys, assigned, organize, openTimedLesson, recordLesson, publish, updateContent, submit, submitFile, submitFiles, stageFile, completeUpload, practiceAttachment, decide, attachment };
}
export const advisorTraining = createAdvisorTraining();
