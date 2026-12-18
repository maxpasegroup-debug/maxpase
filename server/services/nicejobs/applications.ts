import { READ_BUDGET, QueryBudgetError } from "@server/services/domain/query-bounds";
import type { AdminApplicationFacts } from "./admin-application-action";
import { interviewConfiguration } from "./recruitment-input";
import { canStudyRole, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { evaluateLevelRule, readLevelEligibility, type LevelRule } from "./level-eligibility";
import { readJourneyPublication } from "./journey-publication";
import { catalogJobKeys } from "./journey-chapter-progress";
import { EarlierLevelRequired, readLessonSummaries, sequenceStudies } from "./lesson-progress";
import { orientationInvitationTitle } from "./participant-notifications";
import { readTransaction } from "@server/models/read-transaction";
import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { createNiceJobsAccessContext, AccessError } from "@server/services/authorization/engine";
import { operationalEvent, notify } from "@server/services/domain/operational-events";
import { applicationStates, formConfiguration, validateAnswers, evaluate, guidedLaunchApplication, type FormConfiguration, type Answers } from "./application-configuration";
import { sanitizePlainText } from "@server/services/security/plain-text";
import { NiceJobsError, NiceJobsUnavailable, configuration } from "./input";
import { opportunityProfile, publicationIssues } from "./opportunity-configuration";
import { publicPostingRole } from "./admin-posting";
import { attachedPostingFile, postingLibraryScope, postingMaterialFields, visibleResource } from "./posting-resources";
import { findPostingApplication, postingVacancies, requirePostingVacancy } from "./posting-vacancies";
import { programmeChecklist, storedConfiguration } from "./programme-checklist";
import { opportunityCapacity } from "./capacity";
import { partnerProgrammeIssues } from "./partner-programme";
import { journeyProfile } from "./journey-profile";
import { isPublicInHouseOpportunity } from "./in-house-opportunity";

const include = { candidate: { select: { displayName: true } }, company: { select: { name: true } }, area: { include: { division: { select: { name: true, parentId: true, status: true } }, version: { include: { template: true, areas: { take: 13, select: { divisionId: true } } } } } } } satisfies Prisma.NiceJobsApplicationInclude;

const pageInput = z.object({ companyId: z.string().max(200).optional(), divisionId: z.string().max(200).optional(), versionId: z.string().max(200).optional(), status: z.enum(applicationStates).optional(), interviewFrom: z.string().date().optional(), interviewTo: z.string().date().optional(), search: z.string().trim().max(120).default(""), after: z.string().max(200).optional(), recent: z.boolean().optional(), limit: z.number().int().min(1).max(100).default(25) }).strict();
const createInput = z.object({ postingRoleId: z.uuid().optional(), versionId: z.string().min(1).max(200), divisionId: z.string().min(1).max(200), answers: z.unknown().default({}) }).strict();
const mutationInput = z.object({ reference: z.string().uuid(), revision: z.number().int().min(0), action: z.enum(["SAVE", "START", "COMPLETE_DETAILS", "SUBMIT", "WITHDRAW", "APPEAL", "ANSWER_APPEAL", "ELIGIBILITY", "SCREENING", "ELIGIBILITY_REVIEW", "SCREENING_REVIEW", "SHORTLIST", "REJECT", "CLOSE"]), answers: z.unknown().optional(), acceptApplicationTerms: z.literal(true).optional(), reason: z.string().trim().max(1000).optional(), candidateMessage: z.string().trim().max(1000).optional(), category: z.string().trim().max(120).optional(), reviewResult: z.enum(["ELIGIBLE", "INELIGIBLE", "PASSED", "FAILED"]).optional() }).strict();
const parseConfig = (raw: string | null) => raw ? configuration.parse(JSON.parse(raw)) : null;
type MaterialAccess = string | { jobKey: string };

export function submittedAnswers(config: FormConfiguration, raw: unknown, submit: boolean, phase: "ALL" | "SHORT" = "ALL", previous?: Answers) {
  try {
    return validateAnswers(config, raw, submit, phase, (key, value) =>
      value === previous?.[key] ? value : sanitizePlainText(value)
    );
  } catch (error) {
    throw new NiceJobsError(error instanceof Error ? error.message : "Check application fields");
  }
}

export function createApplicationService(client: PrismaClient = prisma) {
  async function publicOpportunities(raw: unknown = {}) {
    const q = z.object({ kind: z.enum(["jobs", "internships", "all"]), code: z.string().trim().min(1).max(40).optional(), after: z.string().max(200).optional(), limit: z.number().int().min(1).max(50).default(12) }).strict().parse(raw);
    const company = await client.organization.findUnique({ where: { slug: "aira-skill-city" }, select: { id: true, status: true, type: true, company: { select: { status: true } } } });
    if (!company || company.status !== "ACTIVE" || company.type !== "COMPANY" || company.company?.status !== "ACTIVE") throw new NiceJobsUnavailable("Opportunities are unavailable");
    const product = await client.product.findUnique({ where: { organizationId_slug: { organizationId: company.id, slug: "nice-jobs" } }, select: { id: true, status: true, division: { select: { parentId: true, status: true, slug: true } } } });
    if (!product || product.status !== "ACTIVE" || product.division?.parentId !== company.id || product.division.status !== "ACTIVE" || product.division.slug !== "aira-career-hub") throw new NiceJobsUnavailable("Opportunities are unavailable");
    const rows = await client.niceJobsVersion.findMany({ where: {
      status: "PUBLISHED", publishedAt: { not: null },
      ...(q.kind !== "all" && { engagement: q.kind === "internships" ? "INTERNSHIP" : { not: "INTERNSHIP" } }),
      publishedFor: { is: { companyId: company.id, productId: product.id, status: "PUBLISHED", visibility: "PUBLIC" } },
      ...(q.code ? { template: { code: q.code } } : {}),
      areas: { some: { division: { parentId: company.id, type: "DIVISION", status: "ACTIVE" } }, every: { division: { parentId: company.id, type: "DIVISION", status: "ACTIVE" } } },
      ...(q.after ? { id: { gt: q.after } } : {})
    }, select: { id: true, templateId: true, title: true, description: true, engagement: true, configuration: true, template: { select: { code: true, company: { select: { name: true } } } }, areas: { select: { divisionId: true, division: { select: { name: true } } }, take: 12 } }, orderBy: { id: "asc" }, take: q.limit + 1 });
    const ready = [];
    for (const row of rows.slice(0, q.limit)) {
      const profile = opportunityProfile(row.configuration);
      if (!isPublicInHouseOpportunity(row.engagement) || publicationIssues(profile, row.description, row.engagement).length || !(await programmeChecklist(client, company.id, row)).ready) continue;
      if (profile?.programme && (await partnerProgrammeIssues(client, company.id, profile)).length) continue;
      const capacity = await opportunityCapacity(client, company.id, row.id, profile);
      if (capacity && !capacity.available) continue;
      const roles = await postingVacancies(client, row);
      if (!roles || roles.some(role => role.remaining > 0)) ready.push({ ...row, roles });
    }
    return { records: ready.map(row => ({ id: row.id, title: row.title, description: row.description, engagement: row.engagement, code: row.template.code, company: row.template.company.name, ...(row.roles && { roles: row.roles }), areas: row.areas, disclosure: candidateDisclosure(row.configuration) })), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null };
  }
  async function boundary(db: Prisma.TransactionClient, userId: string, own: boolean) {
    const company = await db.organization.findUniqueOrThrow({ where: { slug: "aira-skill-city" }, select: { id: true, name: true, type: true, status: true, company: { select: { status: true } } } });
    const product = await db.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: company.id, slug: "nice-jobs" } }, include: { division: true } });
    if (company.type !== "COMPANY" || company.status !== "ACTIVE" || company.company?.status !== "ACTIVE" || product.status !== "ACTIVE" || product.division?.slug !== "aira-career-hub" || product.division.parentId !== company.id || product.division.status !== "ACTIVE") throw new NiceJobsUnavailable("Nice Jobs is unavailable");
    const ctx = await createNiceJobsAccessContext(userId, db, undefined, { organizationId: company.id });
    if (!ctx.active || !ctx.user?.personId) throw new AccessError("Access denied");
    if (own) {
      await ctx.requireAccess("organization.read", { organizationId: product.division.id });
      await ctx.requireAccess("nicejobs.application.self", { organizationId: product.division.id });
    }
    return { company, product, ctx, personId: ctx.user.personId };
  }
  type Boundary = Awaited<ReturnType<typeof boundary>>;
  type Row = Prisma.NiceJobsApplicationGetPayload<{ include: typeof include }>;
  async function acceptedRoles(db: Prisma.TransactionClient, b: Boundary, reference?: string) {
    const rows = await db.niceJobsApplication.findMany({
      where: { reference, companyId: b.company.id, candidateId: b.personId, postingRoleId: { not: null }, status: "OFFER_ACCEPTED",
        offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
        area: { division: { parentId: b.company.id, status: "ACTIVE" }, version: { template: { companyId: b.company.id,
          productId: b.product.id, status: { not: "ARCHIVED" } } } } },
      select: { reference: true, divisionId: true, postingRoleId: true, area: { select: { version: { select: { template: { select: {
        code: true, publishedVersion: { select: { configuration: true, publishedAt: true, areas: { select: { divisionId: true } } } }
      } } } } } } }, orderBy: { reference: "asc" }
    });
    return rows.flatMap(row => {
      const version = row.area.version.template.publishedVersion;
      if (!version?.publishedAt || !version.areas.some(area => area.divisionId === row.divisionId)) return [];
      const role = storedConfiguration(version.configuration)?.posting?.roles?.find(item => item.id === row.postingRoleId);
      return role?.resources?.length ? [{ reference: row.reference, divisionId: row.divisionId, role,
        jobKey: journeyJobKey(row.area.version.template.code, role.id) }] : [];
    });
  }
  async function materialRoles(db: Prisma.TransactionClient, b: Boundary, access?: MaterialAccess) {
    if (typeof access !== "object") return acceptedRoles(db, b, access === undefined ? undefined : z.uuid().parse(access));
    const job = await unlockedJob(db, b, access.jobKey).catch(error => {
      if (error instanceof EarlierLevelRequired) return null;
      throw error;
    });
    if (!job?.role || job.areas.length !== 1) return [];
    const roleId = job.role.id;
    const version = await db.niceJobsVersion.findUnique({ where: { id: job.id }, select: { configuration: true } });
    const role = storedConfiguration(version?.configuration ?? null)?.posting?.roles?.find(item => item.id === roleId);
    if (!role?.resources?.length) return [];
    const divisionId = job.areas[0].divisionId;
    // Resolve live posting resources only for lessons the participant can open.
    const links = await db.niceJobsAdvisorLesson.findMany({
      where: { jobKey: access.jobKey, divisionId, NOT: { materialIds: { isEmpty: true } } },
      select: { id: true, publication: true, materialIds: true },
    });
    const linked = new Set(links.flatMap(row => row.materialIds));
    const visible = new Set(links.filter(row => row.publication === "PUBLISHED" && !job.learning.expired &&
      !job.learning.needsStart && job.learning.unlockedIds.includes(row.id)).flatMap(row => row.materialIds));
    const resources = role.resources.filter(item => !linked.has(item.id) || visible.has(item.id));
    return resources.length ? [{ reference: access.jobKey, jobKey: access.jobKey, divisionId, role: { ...role, resources } }] : [];
  }
  async function jobResources(userId: string, access?: MaterialAccess) {
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, true);
      const groups = await materialRoles(db, b, access);
      const items = groups.flatMap(({role}) => role.resources!);
      const libraryIds = items.flatMap(item => item.kind === "library" ? [item.contentId] : []);
      const fileIds = items.flatMap(item => item.kind === "file" ? [item.fileId] : []);
      const sources = libraryIds.length ? await db.niceJobsKnowledgeVersion.findMany({
        where: { ...postingLibraryScope(b.company.id, groups.map(group => group.divisionId)), contentId: { in: libraryIds } },
        select: { contentId: true, title: true, organizationId: true, audience: true },
      }) : [];
      const byId = new Map(sources.map(source => [source.contentId, source]));
      const files = fileIds.length ? await db.niceJobsContentFile.findMany({ where: { companyId: b.company.id, id: { in: fileIds } },
        select: { id: true, organizationId: true, postingRoleId: true, mediaType: true } }) : [];
      const filesById = new Map(files.map(file => [file.id, file]));
      return groups.flatMap(({ reference, jobKey, role, divisionId }) => {
        const resources = role.resources!.flatMap<ReturnType<typeof visibleResource>>(item => {
          if (item.kind === "link") return [item];
          if (item.kind === "file") {
            const file = filesById.get(item.fileId);
            return file?.postingRoleId === role.id && file.organizationId === divisionId ? [visibleResource(item, file.mediaType)] : [];
          }
          const source = byId.get(item.contentId);
          return source && (source.audience === "COMPANY" || source.organizationId === divisionId) ? [{ ...item, title: source.title }] : [];
        });
        return resources.length ? [{ reference, jobKey, title: role.title, resources }] : [];
      });
    });
  }
  async function jobTrainingMaterial(userId: string, access: MaterialAccess, resourceId: string) {
    z.uuid().parse(resourceId);
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, true);
      const [entry] = await materialRoles(db, b, access);
      const item = entry?.role.resources?.find(resource => resource.id === resourceId);
      if (!entry || item?.kind !== "library") throw new AccessError("Training resource unavailable");
      const source = await db.niceJobsKnowledgeVersion.findFirst({
        where: { ...postingLibraryScope(b.company.id, [entry.divisionId]), contentId: item.contentId },
        select: postingMaterialFields,
      });
      if (!source) throw new AccessError("Training resource unavailable");
      const { privateReference, organizationId, ...material } = source;
      const file = privateReference && await db.niceJobsContentFile.findFirst({ where: { id: privateReference, companyId: b.company.id,
        organizationId, postingRoleId: null }, select: { mediaType: true } });
      return { ...material, jobTitle: entry.role.title, hasFile: Boolean(file), mediaType: file ? file.mediaType : null };
    });
  }
  async function jobResourceFile(userId: string, access: MaterialAccess, resourceId: string) {
    z.uuid().parse(resourceId);
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, true);
      const [entry] = await materialRoles(db, b, access);
      if (!entry) throw new AccessError("Job file unavailable");
      return attachedPostingFile(db, b.company.id, entry.divisionId, entry.role, resourceId);
    });
  }
  function publicRecord(row: Row) {
    const config = parseConfig(row.area.version.configuration);
    const guided = guidedLaunchApplication(row.area.version.template.code, config);
    const role = config?.posting?.roles?.find(item => item.id === row.postingRoleId);
    const jobArchived = row.area.version.template.status === "ARCHIVED";
    return { jobArchived, id: row.id, postingRoleId: row.postingRoleId, reference: row.reference, applicationId: row.applicationId, versionId: row.versionId, revision: row.revision, status: row.status, eligibilityStatus: row.eligibilityStatus, screeningStatus: row.screeningStatus, submittedAt: row.submittedAt, updatedAt: row.updatedAt, candidateMessage: row.candidateMessage, title: role?.title ?? row.area.version.title, code: row.area.version.template.code, guided, company: config?.posting?.companyName || row.company.name, division: row.area.division.name, disclosure: candidateDisclosure(row.area.version.configuration), nextStep: jobArchived && ["DRAFT", "ORIENTATION_INVITED"].includes(row.status) ? "This job has been archived. Browse open jobs." : row.status === "DRAFT" ? guided ? "Complete the short application" : "Complete and submit your application" : row.status === "ORIENTATION_INVITED" ? "Open your application to complete orientation or submit detailed answers" : row.status === "SHORTLISTED" ? "Await the next published review step" : row.status === "INTERVIEW" ? "Check your interview schedule" : row.status === "MANAGEMENT_REVIEW" ? "Await management decision" : row.status === "APPROVED" ? "Await offer preparation" : row.status === "OFFER" ? "Review your issued offer" : row.status === "OFFER_ACCEPTED" ? "Start your approved training" : row.status === "OFFER_DECLINED" ? "No further action" : ["REJECTED", "WITHDRAWN", "CLOSED"].includes(row.status) ? "No further action" : row.eligibilityStatus === "NOT_CONFIGURED" || row.screeningStatus === "NOT_CONFIGURED" ? "Await configured review criteria" : "Application under review" };
  }
  async function load(db: Prisma.TransactionClient, b: Boundary, reference: string, own: boolean) {
    const row = await db.niceJobsApplication.findFirst({ where: { reference, companyId: b.company.id, ...(own ? { candidateId: b.personId } : { divisionId: { in: b.ctx.organizationIds("nicejobs.application.read") } }), area: { version: { template: { companyId: b.company.id, productId: b.product.id } }, division: { parentId: b.company.id, status: "ACTIVE" } } }, include });
    if (!row) throw new AccessError("Application unavailable");
    if (!own) await b.ctx.requireAccess("nicejobs.application.read", { organizationId: row.divisionId });
    return row;
  }
  async function record(db: Prisma.TransactionClient, b: Boundary, row: Row, action: string, previousState: string, reason?: string, evidence?: unknown) {
    const event = await operationalEvent(db, { actorUserId: b.ctx.user!.id, actorPersonId: b.personId, organizationId: row.divisionId, action: "nicejobs.application." + action.toLowerCase(), entityType: "NiceJobsApplication", entityId: row.id, result: "SUCCESS", metadata: { reference: row.reference, from: previousState, to: row.status, revision: row.revision } });
    await db.niceJobsApplicationHistory.create({ data: { applicationId: row.id, revision: row.revision, eventId: event.id, action, previousState, nextState: row.status, internalReason: reason, candidateMessage: row.candidateMessage, evidence: evidence ? JSON.stringify(evidence) : null } });
  }
  async function notification(db: Prisma.TransactionClient, b: Boundary, row: Row, message?: string, title = "Application update") {
    // Delivery is optional when the reviewed candidate membership lacks notification access.
    const recipient = await createNiceJobsAccessContext(row.creatorUserId, db, undefined, { organizationId: b.product.division!.id });
    if (!recipient.active || recipient.user?.personId !== row.candidateId || !(await recipient.decide("notification.read", { organizationId: b.product.division!.id })).allowed || !(await recipient.decide("organization.read", { organizationId: b.product.division!.id })).allowed || !(await recipient.decide("nicejobs.application.self", { organizationId: b.product.division!.id })).allowed) return;
    await notify(db, b.ctx.user!.id, row.creatorUserId, { organizationId: b.product.division!.id, resourceType: "NICE_JOBS_APPLICATION", resourceId: row.id }, "NICE_JOBS_APPLICATION", title, message ?? `${row.applicationId ?? "Draft application"}: ${row.status.replaceAll("_", " ")}`, `nicejobs:${row.reference}:${row.revision}`);
  }
  async function publishedJobs(db: Prisma.TransactionClient, b: Boundary, q: z.infer<typeof pageInput>, codes?: string[], includeFilledRoles = false) {
    if (q.companyId && q.companyId !== b.company.id) throw new AccessError("Access denied");
    const records = await db.niceJobsVersion.findMany({ where: { status: "PUBLISHED", publishedAt: { not: null }, engagement: { notIn: ["INDEPENDENT_PARTNER", "NOT_CONFIRMED"] }, publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", visibility: "PUBLIC", ...(codes && { code: { in: codes } }) } }, ...(q.versionId ? { id: q.versionId } : q.after ? { id: { gt: q.after } } : {}), title: { contains: q.search }, areas: { some: { ...(q.divisionId ? { divisionId: q.divisionId } : {}), division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" } }, every: { division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" } } } }, select: { id: true, templateId: true, publishedAt: true, title: true, description: true, engagement: true, configuration: true, template: { select: { code: true, createdAt:true, company: { select: { name: true } } } }, areas: { take: 12, select: { divisionId: true, division: { select: { name: true } } } } }, orderBy: { id: "asc" }, take: q.limit + 1 });
    const ready = [];
    for (const v of records.slice(0, q.limit)) {
      const profile = opportunityProfile(v.configuration);
      if (!isPublicInHouseOpportunity(v.engagement) || publicationIssues(profile, v.description, v.engagement).length || !(await programmeChecklist(db, b.company.id, v)).ready) continue;
      if (profile?.programme && (await partnerProgrammeIssues(db, b.company.id, profile)).length) continue;
      const capacity = await opportunityCapacity(db, b.company.id, v.id, profile);
      if (capacity && !capacity.available) continue;
      const roles = await postingVacancies(db, v, undefined, includeFilledRoles ? b.personId : undefined);
      if (v.engagement === "INTERNSHIP" && !roles) continue;
      if (includeFilledRoles || !roles || roles.some(role => role.remaining > 0)) ready.push({ ...v, roles });
    }
    return { records: ready.map(v => ({ id: v.id, listedAt:v.template.createdAt, publishedAt: v.publishedAt, title: v.title, description: v.description, engagement: v.engagement, code: v.template.code, company: v.template.company.name, ...(v.roles && { roles: v.roles }), areas: v.areas, disclosure: candidateDisclosure(v.configuration), form: formConfiguration(parseConfig(v.configuration)) })), nextCursor: records.length > q.limit ? records[q.limit - 1].id : null };
  }
  async function allPublished(db: Prisma.TransactionClient, b: Boundary) {
    const all = [];
    let after: string | undefined;
    do {
      const page = await publishedJobs(db, b, { search: "", limit: 100, after }, undefined, true);
      all.push(...page.records);
      if (all.length > READ_BUDGET) throw new QueryBudgetError();
      after = page.nextCursor ?? undefined;
    } while (after);
    return all;
  }

  async function studyProgress(db: Prisma.TransactionClient, b: Boundary) {
    const jobs = await allPublished(db, b);
    const settings = await db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: b.company.id },
      select: { futureChapters: true } });
    const publication = readJourneyPublication(settings?.futureChapters);
    const order = catalogJobKeys(jobs, [], publication.levelJobs);
    const summaries = await readLessonSummaries(db, b.ctx.user!.id, jobs, publication.lessonDays);
    const unavailable = new Set(jobs.flatMap(job => (job.roles ?? []).filter(role => !role.remaining && !role.reservedForParticipant)
      .map(role => journeyJobKey(job.code, role.id))));
    const studies = sequenceStudies(order, summaries, unavailable);
    const earned = new Set([...studies].filter(([, state]) => state.learning.complete && !state.blockedBy).map(([key]) => key));
    return { jobs, earned, studies, placements: publication.levelJobs };
  }

  async function completedLevels(db: Prisma.TransactionClient, b: Boundary, progress?: Awaited<ReturnType<typeof studyProgress>>) {
    const { jobs, earned } = progress ?? await studyProgress(db, b);
    const { readCompletedPostingLevels } = await import("./posting-level-progress");
    return readCompletedPostingLevels(db, { userId: b.ctx.user!.id, personId: b.personId, companyId: b.company.id,
      productId: b.product.id, trainingAccess: () => b.ctx.decide("nicejobs.onboarding.self", { organizationId: b.product.division!.id }) },
      async () => jobs, earned);
  }

  async function journeyEligibility(db: Prisma.TransactionClient, b: Boundary, rule: LevelRule, earned?: Set<string>) {
    const access = await readLevelEligibility(db, { companyId: b.company.id, productId: b.product.id, personId: b.personId }, rule);
    if (access.ready || !rule.requireReadiness) return access;
    const credits = earned ?? (await studyProgress(db, b)).earned;
    return evaluateLevelRule(rule, [...credits].some(key => key.split("/")[0] === rule.sourceCode), access.verified);
  }

  async function studyPlan(db: Prisma.TransactionClient, b: Boundary) {
    const progress = await studyProgress(db, b);
    const { jobs, studies, earned, placements } = progress;
    const completed = jobs.some(job => job.roles?.some(role => role.minimumCompletedLevels))
      ? await completedLevels(db, b, progress) : undefined;
    const records = jobs.map(job => ({ ...job, roles: job.roles?.map(role =>
      ({ ...role, completedLevels: role.minimumCompletedLevels ? completed : undefined })) }));
    const eligibility = new Map<string, Awaited<ReturnType<typeof readLevelEligibility>>>();
    for (const job of jobs) {
      const rule = job.disclosure?.journey?.prerequisite;
      if (!rule) continue;
      eligibility.set(job.id, await journeyEligibility(db, b, rule, earned));
    }
    return { records, nextCursor: null, eligibility, studies, placements };
  }
  async function levelCatalog(userId: string) {
    return readTransaction(client, async db => studyPlan(db, await boundary(db, userId, true)));
  }
  async function participantJobs(db: Prisma.TransactionClient, b: Boundary, q: z.infer<typeof pageInput>, includeFilledRoles: boolean, codes?: string[]) {
    const page = await publishedJobs(db, b, q, codes, includeFilledRoles);
    const gated = page.records.some(job => job.roles?.some(role => role.minimumCompletedLevels > 0));
    const completed = gated ? await completedLevels(db, b) : undefined;
    return { ...page, records: page.records.map(job => ({ ...job, roles: job.roles?.map(role =>
      ({ ...role, completedLevels: role.minimumCompletedLevels ? completed : undefined })) })) };
  }
  async function opportunities(userId: string, raw: unknown = {}, includeFilledRoles = false) {
    const q = pageInput.parse(raw);
    return readTransaction(client, async db => participantJobs(db, await boundary(db, userId, true), q, includeFilledRoles));
  }
  async function unlockedJob(db: Prisma.TransactionClient, b: Boundary, jobKey: string) {
    const code = jobKey.split("/")[0];
    const plan = await studyPlan(db, b);
    const study = plan.studies.get(jobKey);
    if (study?.blockedBy) throw new EarlierLevelRequired("Unlock this job by finishing the previous level first.");
    if (!study) return null;
    const job = plan.records.find(row => row.code === code);
    if (!job) return null;
    const role = job.roles?.find(item => journeyJobKey(job.code, item.id) === jobKey);
    if (job.roles ? !role || !canStudyRole(role) : jobKey !== job.code) return null;
    const rule = job.disclosure?.journey?.prerequisite;
    if (rule && !plan.eligibility.get(job.id)?.eligible) return null;
    return { id: job.id, areas: job.areas, role, learning: study.learning };
  }
  async function applicationForPosting(userId: string, versionId: string, postingRoleId?: string) {
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, true);
      const version = await db.niceJobsVersion.findFirst({
        where: { id: versionId, publishedAt: { not: null }, template: { companyId: b.company.id, productId: b.product.id } },
        select: { id: true, templateId: true, configuration: true },
      });
      return version && findPostingApplication(db, version, b.personId, b.company.id, postingRoleId);
    });
  }
  async function requireJourneyEligibility(db: Prisma.TransactionClient, b: Boundary, version: { configuration: string | null; template: { code: string } }) {
    const rule = opportunityProfile(version.configuration)?.journey?.prerequisite;
    if (!rule) return;
    if (version.template.code === rule.sourceCode) throw new NiceJobsError("The published level prerequisite must refer to an earlier opportunity.");
    const access = await journeyEligibility(db, b, rule);
    if (!access.eligible) throw new NiceJobsError("Complete the published level requirements in My Journey before applying.");
  }
  async function levelEligibility(userId: string, versionId: string) {
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, true);
      const version = await db.niceJobsVersion.findFirst({ where: { id: versionId, status: "PUBLISHED", publishedAt: { not: null },
        publishedFor: { is: { companyId: b.company.id, productId: b.product.id, visibility: "PUBLIC", status: "PUBLISHED" } } },
        select: { configuration: true } });
      const rule = version && opportunityProfile(version.configuration)?.journey?.prerequisite;
      return rule ? journeyEligibility(db, b, rule) : null;
    });
  }
  async function create(userId: string, raw: unknown) {
    const data = createInput.parse(raw);
    try { return await client.$transaction(async db => {
      const b = await boundary(db, userId, true);
      const area = await db.niceJobsVersionArea.findFirst({ where: { versionId: data.versionId, divisionId: data.divisionId, division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" }, version: { status: "PUBLISHED", publishedAt: { not: null }, publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", visibility: "PUBLIC" } } } }, include: { version: { include: { template: true, areas: { take: 13, select: { divisionId: true } } } } } });
      if (!area) throw new NiceJobsError("This job is not receiving applications");
      await requireJourneyEligibility(db, b, area.version);
      if (!isPublicInHouseOpportunity(area.version.engagement)) throw new NiceJobsError("This in-house opportunity is not available for applications");
      if (publicationIssues(opportunityProfile(area.version.configuration), area.version.description, area.version.engagement).length) throw new NiceJobsError("This job's publication details are incomplete. Applications are unavailable.");
      if ((area.version.engagement === "INDEPENDENT_PARTNER" || opportunityProfile(area.version.configuration)?.programme) && (await partnerProgrammeIssues(db, b.company.id, opportunityProfile(area.version.configuration))).length) throw new NiceJobsError("This programme is paused, closed, or its approved commercial terms have changed. New applications are unavailable.");
      if (!(await programmeChecklist(db, b.company.id, area.version)).ready) throw new NiceJobsError("This job's programme setup is incomplete. Applications are unavailable.");
      await requirePostingVacancy(db, area.version, b.personId, data.postingRoleId, () => completedLevels(db, b));
      await db.niceJobsVersion.update({ where: { id: data.versionId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
      const programmeId = opportunityProfile(area.version.configuration)?.programme?.id;
      if (programmeId) await db.program.update({ where: { id: programmeId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
      const capacity = await opportunityCapacity(db, b.company.id, data.versionId, opportunityProfile(area.version.configuration));
      if (capacity && !capacity.available) throw new NiceJobsError("This opportunity has reached its approved capacity. Existing applications remain available.");
      const config = formConfiguration(parseConfig(area.version.configuration));
      const answers = submittedAnswers(config, data.answers, false);
      const row = await db.niceJobsApplication.create({ data: { candidateId: b.personId, creatorUserId: userId, companyId: b.company.id, versionId: data.versionId, divisionId: data.divisionId, answers: JSON.stringify(answers), postingRoleId: data.postingRoleId, activeKey: [b.personId, data.versionId, data.postingRoleId].filter(Boolean).join(":") }, include });
      await record(db, b, row, "CREATED", "DRAFT");
      return publicRecord(row);
    }); } catch (e) {
      if (isUnique(e)) throw new NiceJobsError("An application already exists for this job version. Open My Applications.");
      throw e;
    }
  }
  async function mutate(userId: string, raw: unknown) {
    const data = mutationInput.parse(raw), own = ["SAVE", "START", "COMPLETE_DETAILS", "SUBMIT", "WITHDRAW", "APPEAL"].includes(data.action);
    if (!own && data.answers !== undefined || data.action !== "REJECT" && (data.category || data.candidateMessage) || !["ELIGIBILITY_REVIEW", "SCREENING_REVIEW"].includes(data.action) && data.reviewResult) throw new NiceJobsError("Unexpected decision fields");
    return client.$transaction(async db => {
      const b = await boundary(db, userId, own), row = await load(db, b, data.reference, own);
      if (row.revision !== data.revision) throw new NiceJobsError("This application changed. Refresh before retrying.");
      const config = parseConfig(row.area.version.configuration), form = formConfiguration(config), answers = JSON.parse(row.answers);
      const patch: Prisma.NiceJobsApplicationUpdateManyMutationInput = { revision: { increment: 1 } };
      let evidence: unknown;
      if (own && data.action !== "APPEAL" && (data.reason || data.category || data.candidateMessage)) throw new NiceJobsError("Unexpected candidate decision fields");
      const guided = guidedLaunchApplication(row.area.version.template.code, config);
      if (["SAVE", "START", "COMPLETE_DETAILS", "SUBMIT"].includes(data.action)) {
        if (!isPublicInHouseOpportunity(row.area.version.engagement) || !(row.status === "DRAFT" || guided && row.status === "ORIENTATION_INVITED" && ["SAVE", "COMPLETE_DETAILS"].includes(data.action)) || row.area.version.status !== "PUBLISHED" || row.area.version.template.status !== "PUBLISHED" || row.area.version.template.publishedVersionId !== row.versionId || row.area.version.template.visibility !== "PUBLIC") throw new NiceJobsError("This application cannot be submitted or edited");
        await requireJourneyEligibility(db, b, row.area.version);
        if (publicationIssues(opportunityProfile(row.area.version.configuration), row.area.version.description, row.area.version.engagement).length) throw new NiceJobsError("This job's publication details are incomplete. Applications are unavailable.");
        if (!(await programmeChecklist(db, b.company.id, row.area.version)).ready) throw new NiceJobsError("This job's programme setup is incomplete. Applications are unavailable.");
        if (guided && data.action === "SUBMIT" || !guided && ["START", "COMPLETE_DETAILS"].includes(data.action) || data.action === "START" && row.status !== "DRAFT" || data.action === "COMPLETE_DETAILS" && row.status !== "ORIENTATION_INVITED") throw new NiceJobsError("Use the configured application journey for this job");
        if (guided && row.status === "ORIENTATION_INVITED") {
          const { requirePreOffer } = await import("./pre-offer");
          await requirePreOffer(db, row.id, row.area.version.configuration);
        }
        if (data.action !== "SAVE" && !data.acceptApplicationTerms) throw new NiceJobsError("Accept the application terms before submitting.");
        patch.answers = JSON.stringify(submittedAnswers(form, data.answers ?? answers, data.action !== "SAVE", data.action === "START" ? "SHORT" : "ALL", answers));
        if (data.action !== "SAVE") {
          await requirePostingVacancy(db, row.area.version, row.candidateId, row.postingRoleId, () => completedLevels(db, b));
        }
        if (data.action === "START" || data.action === "SUBMIT") {
          const year = new Date().getUTCFullYear();
          const counter = await db.niceJobsApplicationSequence.upsert({ where: { year }, create: { year, value: 1 }, update: { value: { increment: 1 } } });
          patch.applicationId = `NJ-${year}-${String(counter.value).padStart(6, "0")}`;
          patch.status = data.action === "START" ? "ORIENTATION_INVITED" : "SUBMITTED";
        }
        if (data.action === "COMPLETE_DETAILS" || data.action === "SUBMIT") {
          const submitted = JSON.parse(patch.answers as string);
          const person = await db.person.findUnique({ where: { id: row.candidateId }, select: { metadata: true } });
          const profile = journeyProfile(person?.metadata ?? null).applicant;
          if (!profile) throw new NiceJobsError("Complete your application profile before submitting this opportunity.");
          const eligibility = evaluate(config, { ...submitted, ...profile }, "eligibility");
          const capacity = await opportunityCapacity(db, b.company.id, row.versionId, opportunityProfile(row.area.version.configuration));
          // A draft already occupies its participant slot.
          const hasRoom = !capacity || capacity.programmeCoverageComplete && capacity.remainingAdmissions > 0 && capacity.participants <= capacity.participantLimit && capacity.programmeRemaining !== 0;

          const screening = evaluate(config, { ...submitted, ...profile }, "screening");
          patch.submittedAt = new Date();
          patch.eligibilityStatus = hasRoom && eligibility.status === "ELIGIBLE" ? "ELIGIBLE" : "NEEDS_REVIEW";
          patch.screeningStatus = patch.eligibilityStatus === "ELIGIBLE" ? (screening.status === "PASSED" ? "PASSED" : "NEEDS_REVIEW") : "PENDING";
          patch.status = patch.eligibilityStatus !== "ELIGIBLE" ? "ELIGIBILITY_REVIEW" : screening.status === "PASSED" ? "SHORTLISTED" : "SCREENING";
          evidence = { versionId: row.versionId, automatic: true, eligibility, screening, acceptedApplicationTerms: true, hasRoom };

        }
      } else if (data.action === "APPEAL" || data.action === "ANSWER_APPEAL") {
        if (!data.reason?.trim() || row.status === "DRAFT") throw new NiceJobsError("Submit a reason linked to a recorded application or work decision.");
        const latest = await db.niceJobsApplicationHistory.findFirst({ where: { applicationId: row.id, action: { in: ["APPEAL", "ANSWER_APPEAL"] } }, orderBy: { revision: "desc" } });
        if (data.action === "APPEAL" && latest?.action === "APPEAL") throw new NiceJobsError("Your appeal is already awaiting human review.");
        if (data.action === "ANSWER_APPEAL") {
          await b.ctx.requireAccess("nicejobs.management.review", { organizationId: row.divisionId });
          if (row.candidateId === b.personId || latest?.action !== "APPEAL") throw new AccessError("An independent reviewer and an open appeal are required.");
        }
        evidence = { respondsToRevision: latest?.revision ?? null };
      } else if (data.action === "WITHDRAW") {
        if (!form.withdrawalStates.includes(row.status as typeof form.withdrawalStates[number]) && !(guided && row.status === "ORIENTATION_INVITED")) throw new NiceJobsError("Withdrawal is not permitted at this stage");
        patch.status = "WITHDRAWN";
      } else {
        const key = { ELIGIBILITY: "evaluate", SCREENING: "evaluate", ELIGIBILITY_REVIEW: "evaluate", SCREENING_REVIEW: "evaluate", SHORTLIST: "shortlist", REJECT: "reject", CLOSE: "close" }[data.action as "ELIGIBILITY" | "SCREENING" | "ELIGIBILITY_REVIEW" | "SCREENING_REVIEW" | "SHORTLIST" | "REJECT" | "CLOSE"];
        await b.ctx.requireAccess("nicejobs.application." + key, { organizationId: row.divisionId });
        if (!data.reason) throw new NiceJobsError("A decision reason is required");
        if (data.action === "CLOSE") {
          if (!["REJECTED", "WITHDRAWN"].includes(row.status)) throw new NiceJobsError("Only rejected or withdrawn records can be closed");
          patch.status = "CLOSED";
        } else {
          if (row.area.version.template.status !== "PUBLISHED" || row.area.version.status !== "PUBLISHED" || !row.area.version.publishedAt || !["SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING"].includes(row.status)) throw new NiceJobsError("This application is not available for a decision");
          switch (data.action) {
            case "ELIGIBILITY_REVIEW":
              if (row.status !== "ELIGIBILITY_REVIEW" || row.eligibilityStatus !== "NEEDS_REVIEW" || !["ELIGIBLE", "INELIGIBLE"].includes(data.reviewResult ?? "")) throw new NiceJobsError("A recorded eligibility review is required");
              patch.eligibilityStatus = data.reviewResult; patch.status = data.reviewResult === "ELIGIBLE" ? "SCREENING" : "ELIGIBILITY_REVIEW"; evidence = { humanReview: true, result: data.reviewResult }; break;
            case "SCREENING_REVIEW":
              if (row.status !== "SCREENING" || row.screeningStatus !== "NEEDS_REVIEW" || !["PASSED", "FAILED"].includes(data.reviewResult ?? "")) throw new NiceJobsError("A recorded screening review is required");
              patch.screeningStatus = data.reviewResult; evidence = { humanReview: true, result: data.reviewResult }; break;
            case "ELIGIBILITY": {
              if (row.status === "SCREENING") throw new NiceJobsError("Eligibility has already been evaluated");
              const result = evaluate(config, answers, "eligibility"); evidence = result;
              patch.eligibilityStatus = result.status === "ELIGIBLE" ? "ELIGIBLE" : "NEEDS_REVIEW"; patch.status = result.status === "ELIGIBLE" ? "SCREENING" : "ELIGIBILITY_REVIEW"; break;
            }
            case "SCREENING": {
              if (row.status !== "SCREENING" || row.eligibilityStatus !== "ELIGIBLE") throw new NiceJobsError("Eligible applications only");
              if (row.screeningStatus !== "PENDING" && row.screeningStatus !== "NOT_CONFIGURED") throw new NiceJobsError("Screening has already been evaluated");
              const result = evaluate(config, answers, "screening"); evidence = result; patch.screeningStatus = result.status === "PASSED" ? "PASSED" : "NEEDS_REVIEW"; break;
            }
            case "SHORTLIST":
              if (row.status !== "SCREENING" || row.eligibilityStatus !== "ELIGIBLE" || row.screeningStatus !== "PASSED" || !await db.niceJobsApplicationHistory.findFirst({ where: { applicationId: row.id, action: { in: ["SCREENING", "SCREENING_REVIEW"] }, evidence: { not: null } } })) throw new NiceJobsError("Verified eligible, passed screening is required");
              patch.status = "SHORTLISTED"; break;
            case "REJECT":
              if (form.rejectionCategories.length && (!data.category || !form.rejectionCategories.includes(data.category))) throw new NiceJobsError("Select a configured rejection category");
              patch.status = "REJECTED"; patch.candidateMessage = data.candidateMessage || null; evidence = { category: data.category ?? null }; break;
          }
        }
      }
      if (["WITHDRAWN", "REJECTED", "CLOSED"].includes(String(patch.status)) && form.duplicatePolicy === "ACTIVE_PER_VERSION") patch.activeKey = null;
      const changed = await db.niceJobsApplication.updateMany({ where: { id: row.id, revision: data.revision, status: row.status }, data: patch });
      if (changed.count !== 1) throw new NiceJobsError("This application changed. Refresh before retrying.");
      const updated = await db.niceJobsApplication.findUniqueOrThrow({ where: { id: row.id }, include });
      await record(db, b, updated, data.action, row.status, data.reason, evidence);
      if (data.action !== "SAVE") await notification(db, b, updated, data.action === "START" ? "Your orientation is ready. Complete it before your detailed application. This is not an offer." : undefined, data.action === "START" ? orientationInvitationTitle : "Application update");
      return publicRecord(updated);
    });
  }
  async function acceptingApplications(db: Prisma.TransactionClient, companyId: string, version: Row["area"]["version"]) {
    return version.status === "PUBLISHED" && Boolean(version.publishedAt) &&
      version.template.status === "PUBLISHED" && version.template.publishedVersionId === version.id && version.template.visibility === "PUBLIC" &&
      isPublicInHouseOpportunity(version.engagement) && !publicationIssues(opportunityProfile(version.configuration), version.description, version.engagement).length &&
      (await programmeChecklist(db, companyId, version)).ready;
  }
  async function blockedSubmissions(db: Prisma.TransactionClient, companyId: string, rows: Row[]) {
    const pending = rows.filter(row => row.status === "DRAFT" || row.status === "ORIENTATION_INVITED");
    const versions = new Map(pending.map(row => [row.versionId, row.area.version]));
    const draftsWithRoles = new Set(pending.filter(row => row.status === "DRAFT" && row.postingRoleId).map(row => row.versionId));
    const blocked = new Set<string>();
    for (const [versionId, version] of versions) {
      const open = await acceptingApplications(db, companyId, version);
      const roles = open && draftsWithRoles.has(versionId) ? await postingVacancies(db, version) : undefined;
      for (const row of pending) {
        if (row.versionId !== versionId) continue;
        if (!open || row.status === "DRAFT" && roles?.some(role => role.id === row.postingRoleId && role.remaining === 0)) blocked.add(row.id);
      }
    }
    return blocked;
  }
  async function adminFacts(db: Prisma.TransactionClient, b: Boundary, rows: Row[]) {
    const facts = new Map<string, AdminApplicationFacts>();
    if (!rows.length) return facts;
    const offerScopes = b.ctx.organizationIds("nicejobs.offer.read");
    const managementScopes = b.ctx.organizationIds("nicejobs.management.review");
    const schedulerScopes = b.ctx.organizationIds("nicejobs.interview.schedule");
    const interviewScopes = b.ctx.organizationIds("nicejobs.interview.read").filter(id =>
      managementScopes.includes(id) || schedulerScopes.includes(id));
    // Only summarize complete interview schedules. A panel member may see just one older round.
    const workflow = await db.niceJobsApplication.findMany({
      where: { id: { in: rows.map(row => row.id) }, companyId: b.company.id },
      select: {
        id: true,
        history: { where: { action: { in: ["APPEAL", "ANSWER_APPEAL"] } }, orderBy: { revision: "desc" }, take: 1, select: { action: true } },
        offers: { where: { activeKey: { not: null }, application: { candidateId: { not: b.personId }, divisionId: { in: offerScopes } } },
          take: 1, select: { status: true, expiresAt: true, snapshot: true } },
        interviews: { where: { application: { candidateId: { not: b.personId }, divisionId: { in: interviewScopes } } },
          orderBy: { number: "desc" }, take: 1, select: { status: true, scheduledAt: true } }
      }
    });
    const requestIds = rows.filter(row => row.status === "MANAGEMENT_REVIEW" && row.candidateId !== b.personId && managementScopes.includes(row.divisionId))
      .flatMap(row => row.reviewRequestId ? [row.reviewRequestId] : []);
    const requests = requestIds.length ? await db.operationalRequest.findMany({
      where: { id: { in: requestIds } },
      select: { id: true, status: true, expiresAt: true,
        approvals: { where: { status: "PENDING" }, take: 100, orderBy: [{ stageIndex: "asc" }, { id: "asc" }],
          select: { stageIndex: true, approver: { select: { person: { select: { displayName: true } } } } } } }
    }) : [];
    const requestById = new Map(requests.map(request => [request.id, request]));
    const byId = new Map(workflow.map(entry => [entry.id, entry]));
    for (const row of rows) {
      const entry = byId.get(row.id);
      const canSeeOffers = row.candidateId !== b.personId && offerScopes.includes(row.divisionId);
      const canSeeReview = row.candidateId !== b.personId && managementScopes.includes(row.divisionId);
      const interview = row.status === "SHORTLISTED" ? interviewConfiguration.safeParse(parseConfig(row.area.version.configuration)?.interview) : undefined;
      const activeOffer = entry?.offers[0];
      let match: AdminApplicationFacts["match"];
      if (activeOffer) {
        try {
          const snapshot = JSON.parse(activeOffer.snapshot);
          if (snapshot?.automaticMatch === true) match = {
            terms: typeof snapshot.terms === "string" ? snapshot.terms : undefined,
            minimumCompletedLevels: typeof snapshot.minimumCompletedLevels === "number" ? snapshot.minimumCompletedLevels : undefined
          };
        } catch { /* Older snapshots may have no readable match criteria. */ }
      }
      const request = row.reviewRequestId ? requestById.get(row.reviewRequestId) : undefined;
      const currentStage = request?.approvals[0]?.stageIndex;
      const approvers = request?.approvals.filter(approval => approval.stageIndex === currentStage)
        .flatMap(approval => approval.approver?.person?.displayName ? [approval.approver.person.displayName] : []);
      let reviewStatus = request?.status;
      if (reviewStatus === "SUBMITTED" && request?.expiresAt && request.expiresAt <= new Date()) reviewStatus = "EXPIRED";
      facts.set(row.id, {
        match, reviewStatus, approvers,
        appealPending: entry?.history[0]?.action === "APPEAL",
        interviewRequired: interview?.success ? interview.data.enabled : null,
        interview: entry?.interviews[0],
        ...(canSeeOffers && { offer: activeOffer ? { status: activeOffer.status, expiresAt: activeOffer.expiresAt } : null }),
        reviewNeedsMore: canSeeReview && row.reviewNeedsMore,
        reviewRequested: canSeeReview && Boolean(row.reviewRequestId)
      });
    }
    return facts;
  }
  async function list(userId: string, own: boolean, raw: unknown = {}, withAdminFacts = false) {
    const q = pageInput.parse(raw);
    if (q.recent && (!own || q.after)) throw new AccessError("Recent application preview unavailable");
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, own), ids = b.ctx.organizationIds("nicejobs.application.read");
      if (q.companyId && q.companyId !== b.company.id || !own && (!ids.length || q.divisionId && !ids.includes(q.divisionId))) throw new AccessError("Access denied");
      const rows = await db.niceJobsApplication.findMany({ where: { companyId: b.company.id, ...(own ? { candidateId: b.personId, ...(q.divisionId ? { divisionId: q.divisionId } : {}) } : { divisionId: { in: q.divisionId ? [q.divisionId] : ids } }), ...(q.versionId ? { versionId: q.versionId } : {}), ...((q.interviewFrom || q.interviewTo) ? { interviews: { some: { scheduledAt: { ...(q.interviewFrom ? { gte: new Date(q.interviewFrom + "T00:00:00.000Z") } : {}), ...(q.interviewTo ? { lt: new Date(new Date(q.interviewTo + "T00:00:00.000Z").getTime() + 86400000) } : {}) } } } } : {}), ...(q.status ? { status: q.status } : {}), ...(q.after ? { id: { gt: q.after } } : {}), ...(q.search ? { OR: [{ applicationId: { contains: q.search } }, ...(!own ? [{ candidate: { displayName: { contains: q.search } } }] : [])] } : {}), area: { version: { template: { companyId: b.company.id, productId: b.product.id } }, division: { parentId: b.company.id, status: "ACTIVE" } } }, include, orderBy: q.recent ? [{ createdAt: "desc" }, { id: "desc" }] : { id: "asc" }, take: q.limit + 1 });
      const page = rows.slice(0, q.limit);
      const facts = withAdminFacts && !own ? await adminFacts(db, b, page) : undefined;
      const blocked = facts ? await blockedSubmissions(db, b.company.id, page) : undefined;
      return { records: page.map(row => own ? publicRecord(row) : { ...publicRecord(row), ...(facts && { adminFacts: { ...facts.get(row.id), submissionBlocked: blocked?.has(row.id) } }), candidate: row.candidate.displayName, version: row.area.version.number }), nextCursor: rows.length > q.limit && !q.recent ? rows[q.limit - 1].id : null, hasMore: rows.length > q.limit };
    });
  }
  async function options(userId: string, own: boolean, selectedVersionId?: string) {
    if (selectedVersionId) z.string().max(200).parse(selectedVersionId);
    return readTransaction(client, async db => {
      const b = await boundary(db, userId, own), ids = b.ctx.organizationIds("nicejobs.application.read");
      if (!own && !ids.length) throw new AccessError("Access denied");
      const divisions = await db.organization.findMany({ where: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE", ...(!own ? { id: { in: ids } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 12 });
      const versionFilter = { template: { companyId: b.company.id, productId: b.product.id, ...(own ? { visibility: "PUBLIC", status: "PUBLISHED" } : {}) },
        areas: { some: { divisionId: { in: divisions.map(d => d.id) } } } };
      const versions = await db.niceJobsVersion.findMany({ where: { ...versionFilter, publishedAt: { not: null } }, select: { id: true, title: true, number: true }, orderBy: { id: "desc" }, take: 50 });
      if (selectedVersionId && !versions.some(v => v.id === selectedVersionId)) {
        const selected = await db.niceJobsVersion.findFirst({ where: { ...versionFilter, id: selectedVersionId, ...(own && { publishedAt: { not: null } }) }, select: { id: true, title: true, number: true } });
        if (!selected) throw new AccessError("Access denied"); versions.push(selected);
      }
      return { company: { id: b.company.id, name: b.company.name }, divisions, versions };
    });
  }
  async function navigation(userId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId, false);
      const scope = { organizationId: b.product.division!.id };
      return { own: (await b.ctx.decide("organization.read", scope)).allowed && (await b.ctx.decide("nicejobs.application.self", scope)).allowed, manage: !!b.ctx.organizationIds("nicejobs.application.read").length, templates: !!b.ctx.organizationIds("nicejobs.job.read").length };
    });
  }
  async function detail(userId: string, reference: string, own: boolean, afterRevision?: number, withAdminFacts = false) {
    z.string().uuid().parse(reference);
    if (afterRevision !== undefined) z.number().int().min(0).parse(afterRevision);
    return client.$transaction(async db => {
      const b = await boundary(db, userId, own), row = await load(db, b, reference, own);
      const form = formConfiguration(parseConfig(row.area.version.configuration));
      const decisionAvailable = row.area.version.template.status === "PUBLISHED" && row.area.version.status === "PUBLISHED" && !!row.area.version.publishedAt;
      const appeals = await db.niceJobsApplicationHistory.findMany({ where: { applicationId: row.id, action: { in: ["APPEAL", "ANSWER_APPEAL"] } }, orderBy: { revision: "desc" }, take: 10, select: { revision: true, action: true, internalReason: true, createdAt: true } });
      const canAnswerAppeal = !own && row.candidateId !== b.personId && (await b.ctx.decide("nicejobs.management.review", { organizationId: row.divisionId })).allowed;
      const person = await db.person.findUnique({ where: { id: row.candidateId }, select: { metadata: true } });
      const vacancies = row.status === "DRAFT" && row.postingRoleId ? await postingVacancies(db, row.area.version) : undefined;
      const selectedRole = vacancies?.find(role => role.id === row.postingRoleId);
      const roleFull = selectedRole?.remaining === 0;
      const levelLock = own && selectedRole?.minimumCompletedLevels && await completedLevels(db, b) < selectedRole.minimumCompletedLevels
        ? levelRequirementLabel(selectedRole.minimumCompletedLevels) : null;
      const now = new Date();
      const jobAssigned = own && row.status === "OFFER_ACCEPTED" && !!await db.niceJobsAssignment.findFirst({
        where: { versionId: row.versionId, divisionId: row.divisionId, profile: { personId: row.candidateId, companyId: row.companyId },
          status: "ACTIVE", lifecycle: "ACTIVE", activatedAt: { not: null }, startDate: { lte: now },
          OR: [{ endDate: null }, { endDate: { gt: now } }] }, select: { id: true } });
      const common = { jobAssigned, roleFull, levelLock, applicant: journeyProfile(person?.metadata ?? null).applicant, appeals, canAnswerAppeal, ...publicRecord(row), candidateName: row.candidate.displayName, answers: JSON.parse(row.answers), form: own ? { ...form, rejectionCategories: [] } : form, canEdit: !roleFull && !levelLock && (row.status === "DRAFT" || row.status === "ORIENTATION_INVITED") && await acceptingApplications(db, b.company.id, row.area.version), canWithdraw: form.withdrawalStates.includes(row.status as typeof form.withdrawalStates[number]) || row.status === "ORIENTATION_INVITED" && guidedLaunchApplication(row.area.version.template.code, parseConfig(row.area.version.configuration)) };
      if (own) return { ...common, management: null };
      const history = await db.niceJobsApplicationHistory.findMany({ where: { applicationId: row.id, ...(afterRevision !== undefined ? { revision: { lt: afterRevision } } : {}) }, orderBy: { revision: "desc" }, take: 26 });
      const events = await db.operationalEvent.findMany({ where: { id: { in: history.map(h => h.eventId) }, entityType: "NiceJobsApplication", entityId: row.id, organizationId: row.divisionId }, select: { id: true, actor: { select: { person: { select: { displayName: true } } } } }, take: 26 });
      const actors = new Map(events.map(e => [e.id, e.actor?.person?.displayName ?? "Recorded actor"]));
      const permissions = await Promise.all(["evaluate", "shortlist", "reject", "close"].map(async action => [action, (decisionAvailable || action === "close") && (await b.ctx.decide("nicejobs.application." + action, { organizationId: row.divisionId })).allowed]));
      const facts = withAdminFacts ? (await adminFacts(db, b, [row])).get(row.id) : undefined;
      return { ...common, management: { ...(facts && { adminFacts: facts }), candidate: row.candidate.displayName, version: row.area.version.number, history: history.slice(0, 25).map(h => ({ ...h, actor: actors.get(h.eventId) ?? "Audit evidence unavailable" })), nextRevision: history.length > 25 ? history[24].revision : null, permissions: Object.fromEntries(permissions) as Record<string, boolean> } };
    });
  }
  return { create, mutate, list, detail, jobResources, jobTrainingMaterial, jobResourceFile, opportunities, levelCatalog, applicationForPosting, publicOpportunities, levelEligibility, options, navigation, internal: { boundary, load, record, notification, completedLevels, requireJourneyEligibility, unlockedJob, studyPlan } };
}
export function candidateDisclosure(configuration: string | null) {
  const profile = opportunityProfile(configuration);
  const posting = profile && storedConfiguration(configuration)?.posting;
  return profile ? { ...(posting?.roles && { posting: { companyName: posting.companyName, programmeDuration: posting.programmeDuration, roles: posting.roles.map(publicPostingRole) } }), journey: profile.journey, qualifyingPayment: profile.capacity ? { minor: profile.capacity.qualifyingPaymentMinor, currency: profile.capacity.currency } : null, legalEmployer: profile.legalEmployer.status === "CONFIRMED" ? profile.legalEmployer.legalName : null, employerLabel: profile.legalEmployer.label, brand: profile.brandLabel, division: profile.divisionLabel, employmentType: profile.employmentType, partnerAgreement: profile.employmentType === "INDEPENDENT_PARTNER" && profile.partnerAgreement?.status === "CONFIRMED" ? { version: profile.partnerAgreement.version, text: profile.partnerAgreement.text } : null, programme: profile.programme ?? null, eligibility: profile.eligibility, compensation: profile.compensation.status === "CONFIRMED" ? profile.compensation.text : "Pending confirmation", incentives: profile.incentives.status === "NOT_APPLICABLE" ? "Not applicable" : profile.incentives.status === "CONFIRMED" ? profile.incentives.text : "Pending confirmation", location: profile.location.status === "CONFIRMED" ? profile.location.text : "Pending confirmation", workArrangement: profile.workArrangement, reportingManager: profile.reportingManager.roleLabel } : null;
}
function isUnique(e: unknown) { return !!e && typeof e === "object" && "code" in e && e.code === "P2002"; }
export const applicationService = createApplicationService();
