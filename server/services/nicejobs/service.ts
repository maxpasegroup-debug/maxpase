import { matchQualifications } from "@client/lib/job-offer-matching";
import { defaultLevelJobs, publishPostingPlacement, readJourneyPublication } from "./journey-publication";
import { attachedPostingFile, postingLibraryScope } from "./posting-resources";
import { adminPostingInput, canUsePostingEditor, postingDisclosure } from "./admin-posting";
import { addCompanyDivision, canAddBusinessArea } from "./business-areas";
import { PrismaClient, type Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { createAccessContext, AccessError } from "@server/services/authorization/engine";
import { activeMembershipWhere, ancestry } from "@server/services/authorization/business-scope";
import { operationalEvent } from "@server/services/domain/operational-events";
import * as input from "./input";
import { opportunityProfile, publicationIssues, type OpportunityConfiguration } from "./opportunity-configuration";
import { partnerProgrammeIssues } from "./partner-programme";
import { parseCommercialTerms, termsMatchProgram } from "@server/services/group/startup-commercial-terms";
import { pbaStartingProposal } from "./pba-proposal";
import { initialOpportunities } from "./initial-opportunities";
import { programmeChecklist, storedConfiguration } from "./programme-checklist";
import { sanitizePlainText } from "@server/services/security/plain-text";

type DB = Prisma.TransactionClient;
type JobListingText = { title: string; description: string | null };

export function currentPartnerApproval(
  event: { eventType: string; createdAt: Date; metadata: string | null; audit: { actorPersonId: string | null; actorUserId: string | null } } | null,
  version: { revision: number; updatedAt: Date }, publisherUserId: string, publisherPersonId: string | null,
) {
  if (event?.eventType !== "nicejobs.job.approved" || !publisherPersonId || !event.audit.actorPersonId ||
      event.audit.actorPersonId === publisherPersonId || !event.audit.actorUserId || event.audit.actorUserId === publisherUserId) return false;
  try {
    const decision = JSON.parse(event.metadata ?? "null");
    if (decision?.to !== "APPROVED") return false;
    // Older approval events lack a revision. Their transaction wrote the event after updating the version.
    return Object.hasOwn(decision, "toRevision") ? decision.toRevision === version.revision : event.createdAt >= version.updatedAt;
  } catch { return false; }
}

export function submittedJobListing(data: JobListingText, stored?: JobListingText): JobListingText {
  const title = stored && data.title === stored.title.trim()
    ? stored.title
    : input.versionInput.shape.title.parse(sanitizePlainText(data.title));
  let description = data.description;
  if (stored && description === (stored.description?.trim() ?? null)) description = stored.description;
  else if (description !== null) description = input.versionInput.shape.description.parse(sanitizePlainText(description));
  return { title, description };
}

const versionInclude = { template: { include: { company: { select: { id: true, name: true } } } }, areas: { take: 12, include: { division: { select: { id: true, name: true } } } } } satisfies Prisma.NiceJobsVersionInclude;
export function createNiceJobsService(client: PrismaClient = prisma) {
  async function boundary(db: DB, userId: string) {
    const company = await db.organization.findUniqueOrThrow({ where: { slug: "aira-skill-city" }, select: { id: true, type: true, status: true, company: { select: { status: true } } } });
    const product = await db.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: company.id, slug: "nice-jobs" } }, select: { id: true, status: true, division: { select: { id: true, slug: true, parentId: true, status: true } } } });
    if (company.type !== "COMPANY" || company.status !== "ACTIVE" || company.company?.status !== "ACTIVE" || product.status !== "ACTIVE" || product.division?.slug !== "aira-career-hub" || product.division.parentId !== company.id || product.division.status !== "ACTIVE") throw new input.NiceJobsUnavailable("Nice Jobs is unavailable");
    const ctx = await createAccessContext(userId, db, undefined, { organizationId: company.id });
    if (!ctx.active) throw new AccessError("Access denied");
    return { company, product, ctx };
  }
  type Boundary = Awaited<ReturnType<typeof boundary>>;
  async function addBusinessArea(userId: string, rawName: unknown) {
    return client.$transaction(async db => addCompanyDivision(db, await boundary(db, userId), rawName, "job"));
  }
  async function audit(db: DB, b: Boundary, action: string, type: string, id: string, divisionId: string, metadata: Prisma.InputJsonObject = {}) {
    await operationalEvent(db, { actorUserId: b.ctx.user!.id, actorPersonId: b.ctx.user!.personId, organizationId: divisionId, action: "nicejobs." + action, entityType: type, entityId: id, result: "SUCCESS", metadata });
  }
  async function areas(db: DB, b: Boundary, ids: string[], key: string) {
    const rows = await db.organization.findMany({ where: { id: { in: ids }, type: "DIVISION", parentId: b.company.id, status: "ACTIVE" }, select: { id: true }, take: 13 });
    if (rows.length !== ids.length) throw new AccessError("Invalid business area");
    for (const id of ids) await b.ctx.requireAccess(key, { organizationId: id });
  }
  async function person(db: DB, b: Boundary, personId: string, divisionId: string, allowSelf = false) {
    if (!allowSelf || personId !== b.ctx.user?.personId) await b.ctx.requireAccess("person.read", { organizationId: divisionId });
    const path = ancestry(b.ctx.nodes, divisionId).map(n => n.id);
    const row = await db.person.findFirst({ where: { id: personId, status: "ACTIVE", memberships: { some: { ...activeMembershipWhere(), projectId: null, OR: [{ organizationId: divisionId }, { organizationId: { in: path }, scope: "DESCENDANTS" }] } } }, select: { id: true } });
    if (!row) throw new AccessError("Person must have active membership in the business area");
  }
  function query(b: Boundary, raw: unknown, key: string) {
    const q = input.listInput.parse(raw);
    if (q.companyId && q.companyId !== b.company.id) throw new AccessError("Access denied");
    const ids = b.ctx.organizationIds(key);
    if (!ids.length || q.divisionId && !ids.includes(q.divisionId)) throw new AccessError("Access denied");
    return { q, ids };
  }
  async function getVersion(db: DB, b: Boundary, id: string, key: string) {
    const v = await db.niceJobsVersion.findFirst({ where: { id, template: { companyId: b.company.id, productId: b.product.id }, areas: { some: {}, every: { divisionId: { in: b.ctx.organizationIds(key) }, division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" } } } }, include: versionInclude });
    if (!v) throw new AccessError("Access denied");
    await areas(db, b, v.areas.map(a => a.divisionId), key);
    return v;
  }
  async function trainingAuthority(db: DB, b: Boundary, data: { divisionIds: string[]; configuration: unknown }, previous: string | null) {
    const next = data.configuration as Record<string, unknown> | null, old = previous ? JSON.parse(previous) : null;
    if (JSON.stringify(next?.programmeSetup) !== JSON.stringify(old?.programmeSetup)) {
      await b.ctx.requireAccess("nicejobs.ojt.configure", { organizationId: b.company.id });
      await areas(db, b, data.divisionIds, "nicejobs.ojt.configure");
    }
    if (JSON.stringify(next?.preOffer) !== JSON.stringify(old?.preOffer) || next?.preOfferRequired !== old?.preOfferRequired) {
      await b.ctx.requireAccess("nicejobs.orientation.manage", { organizationId: b.company.id });
      await areas(db, b, data.divisionIds, "nicejobs.orientation.manage");
    }
    for (const [section, marker, permission] of [["orientation", "modules", "nicejobs.orientation.manage"], ["ojt", "stages", "nicejobs.ojt.configure"], ["readiness", "criteria", "nicejobs.ojt.configure"]]) {
      const n = next?.[section], p = old?.[section];
      if (JSON.stringify(n) !== JSON.stringify(p) && (n && typeof n === "object" && marker in n || p && typeof p === "object" && marker in p)) {
        await b.ctx.requireAccess(permission, { organizationId: b.company.id });
        await areas(db, b, data.divisionIds, permission);
      }
    }
  }
  async function opportunityReferences(db: DB, b: Boundary, profile: OpportunityConfiguration | null, divisionIds: string[], allowSelfManager = false) {
    if (!profile) return;
    if (profile.legalEmployer.organizationId && profile.legalEmployer.organizationId !== b.company.id) throw new input.NiceJobsError("External employer recruitment authority is not configured. Keep the supplied employer label pending verification.");
    if (profile.legalEmployer.organizationId) {
      const employer = await db.companyProfile.findUnique({ where: { organizationId: b.company.id }, select: { legalName: true } });
      if (profile.legalEmployer.status === "CONFIRMED" && employer?.legalName !== profile.legalEmployer.legalName) throw new input.NiceJobsError("Legal employer name must match the canonical company record");
    }
    if (profile.brandId) {
      const brand = await db.brand.findFirst({ where: { id: profile.brandId, organizationId: b.company.id, status: "ACTIVE" }, select: { name: true } });
      if (!brand || profile.brandLabel !== brand.name) throw new input.NiceJobsError("Brand must belong to the employer company and use its recorded name");
    }
    if (profile.programme) {
      const program = await db.program.findFirst({ where: { id: profile.programme.id, companyOrganizationId: b.company.id }, select: { id: true } });
      if (!program) throw new input.NiceJobsError("Programme must belong to this company");
    }
    if (profile.reportingManager.personId) for (const divisionId of divisionIds) await person(db, b, profile.reportingManager.personId, divisionId, allowSelfManager);
  }
  async function create(userId: string, raw: unknown) {
    const data = input.createInput.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await b.ctx.requireAccess("nicejobs.job.create", { organizationId: b.company.id });
      await areas(db, b, data.divisionIds, "nicejobs.job.create");
      await trainingAuthority(db, b, data, null);
      await opportunityReferences(db, b, data.configuration?.opportunity ?? null, data.divisionIds);
      const t = await db.niceJobsTemplate.create({ data: { companyId: b.company.id, productId: b.product.id, code: data.code, visibility: data.visibility } }).catch((error: unknown) => {
        if (error && typeof error === "object" && "code" in error && error.code === "P2002") throw new input.NiceJobsError("This job code is already in use. Enter a different code.");
        throw error;
      });
      const v = await db.niceJobsVersion.create({ data: { templateId: t.id, number: 1, ...submittedJobListing(data), engagement: data.engagement, context: data.context, configuration: data.configuration ? JSON.stringify(data.configuration) : null, areas: { create: data.divisionIds.map(divisionId => ({ divisionId })) } } });
      await audit(db, b, "job.created", "NiceJobsTemplate", t.id, b.company.id, { versionId: v.id, number: 1, status: "DRAFT" });
      await audit(db, b, "version.created", "NiceJobsVersion", v.id, b.company.id, { number: 1 });
      return v;
    });
  }
  async function edit(userId: string, id: string, revision: number, raw: unknown) {
    const data = input.versionInput.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId), v = await getVersion(db, b, id, "nicejobs.job.edit");
      await b.ctx.requireAccess("nicejobs.job.edit", { organizationId: b.company.id });
      if (v.publishedAt || v.status !== "DRAFT" || v.template.status === "ARCHIVED") throw new input.NiceJobsError("Only an unpublished draft can be edited");
      if (storedConfiguration(v.configuration)?.programmeSetup && !data.configuration?.programmeSetup) throw new input.NiceJobsError("Programme setup cannot be removed after configuration. Keep incomplete requirements in the draft.");
      const previousOjt=storedConfiguration(v.configuration)?.ojt;
      if(previousOjt && "stages" in previousOjt && previousOjt.curriculum && (!data.configuration?.ojt || !("stages" in data.configuration.ojt) || !data.configuration.ojt.curriculum)) throw new input.NiceJobsError("A configured curriculum cannot be removed to bypass review");
      await areas(db, b, data.divisionIds, "nicejobs.job.edit");
      await trainingAuthority(db, b, { ...data, divisionIds: [...new Set([...data.divisionIds, ...v.areas.map(a => a.divisionId)])] }, v.configuration);
      await opportunityReferences(db, b, data.configuration?.opportunity ?? null, data.divisionIds);
      const result = await db.niceJobsVersion.updateMany({ where: { id, revision, status: "DRAFT", publishedAt: null }, data: { ...submittedJobListing(data, v), engagement: data.engagement, context: data.context, configuration: data.configuration ? JSON.stringify(data.configuration) : null, revision: { increment: 1 } } });
      if (result.count !== 1) throw new input.NiceJobsError("This draft changed. Refresh before retrying");
      await db.niceJobsVersionArea.deleteMany({ where: { versionId: id } });
      await db.niceJobsVersionArea.createMany({ data: data.divisionIds.map(divisionId => ({ versionId: id, divisionId })) });
      await audit(db, b, "job.modified", "NiceJobsVersion", id, b.company.id, { fromRevision: revision, toRevision: revision + 1 });
      return db.niceJobsVersion.findUniqueOrThrow({ where: { id } });
    });
  }
  async function editListing(userId: string, id: string, revision: number, raw: unknown) {
    const data = input.versionInput.pick({title:true,description:true}).parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db,userId), v = await getVersion(db,b,id,"nicejobs.job.edit");
      await getVersion(db,b,id,"nicejobs.job.read");
      const changed = await db.niceJobsVersion.updateMany({where:{id, revision, status:"DRAFT", publishedAt:null, template:{status:{not:"ARCHIVED"}}},
        data:{...submittedJobListing(data,v), revision:{increment:1}}});
      if (!changed.count) throw new input.NiceJobsError("The draft changed. Reopen it before saving.");
      await audit(db,b,"job.modified","NiceJobsVersion",id,v.areas[0].divisionId,{fromRevision:revision, toRevision:revision+1});
    });
  }
  async function postingFile(userId: string, versionId: string, roleId: string, resourceId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const version = await getVersion(db, b, versionId, "nicejobs.job.read");
      if (version.areas.length !== 1) throw new AccessError("Job file unavailable");
      const role = storedConfiguration(version.configuration)?.posting?.roles?.find(item => item.id === roleId);
      return attachedPostingFile(db, b.company.id, version.areas[0].divisionId, role, resourceId);
    });
  }
  async function postingLibrary(userId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const readable = b.ctx.organizationIds("nicejobs.knowledge.read");
      const rows = await db.niceJobsKnowledgeVersion.findMany({
        where: { ...postingLibraryScope(b.company.id, readable), organizationId: { in: readable } },
        select: { id: true, contentId: true, title: true, organizationId: true, audience: true },
        orderBy: [{ title: "asc" }, { id: "asc" }],
      });
      return rows.map(({ organizationId, audience, ...item }) => ({ ...item, divisionId: audience === "COMPANY" ? null : organizationId }));
    });
  }
  async function savePosting(userId: string, raw: unknown) {
    const data = adminPostingInput.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const key = data.id ? "nicejobs.job.edit" : "nicejobs.job.create";
      await areas(db, b, [data.divisionId], key);
      const prior = data.id ? await getVersion(db, b, data.id, key) : null;
      if (prior && (!canUsePostingEditor(prior) || prior.status !== "DRAFT" || prior.publishedAt || prior.template.status === "ARCHIVED"))
        throw new input.NiceJobsError("This job is no longer an editable posting draft.");
      if (prior && !prior.configuration) {
        await b.ctx.requireAccess(key, { organizationId: b.company.id });
        if (data.intent === "publish") await b.ctx.requireAccess("nicejobs.job.publish", { organizationId: b.company.id });
      }
      const listing = submittedJobListing({ title: data.title, description: data.description || null }, prior ?? undefined);
      const previous = storedConfiguration(prior?.configuration ?? null)?.posting;
      if (data.terms.companyName && data.terms.companyName !== previous?.companyName)
        data.terms.companyName = sanitizePlainText(data.terms.companyName);
      for (const role of data.terms.roles) {
        const original = previous?.roles?.find(item => item.id === role.id);
        if (original?.completionIncentiveINR !== undefined && role.completionIncentiveINR === undefined)
          role.completionIncentiveINR = original.completionIncentiveINR;
        if (original?.journeyLevel !== undefined && !Object.hasOwn(role, "journeyLevel")) role.journeyLevel = original.journeyLevel;
        if (original?.title !== role.title) role.title = sanitizePlainText(role.title);
        if (original?.incentive !== role.incentive) role.incentive = sanitizePlainText(role.incentive);
        for (const resource of role.resources ?? []) {
          if (original?.resources?.find(item => item.id === resource.id)?.title !== resource.title)
            resource.title = sanitizePlainText(resource.title);
          if (!resource.title) throw new input.NiceJobsError("Enter a title for each job resource.");
        }
      }
      const libraryLinks = data.terms.roles.flatMap(role => (role.resources ?? []).filter(item => item.kind === "library"));
      if (libraryLinks.length) {
        const sources = await db.niceJobsKnowledgeVersion.findMany({
          where: { ...postingLibraryScope(b.company.id, [data.divisionId]), contentId: { in: libraryLinks.map(item => item.contentId) },
            organizationId: { in: b.ctx.organizationIds("nicejobs.knowledge.read") } },
          select: { contentId: true, title: true },
        });
        const titles = new Map(sources.map(item => [item.contentId, item.title]));
        for (const link of libraryLinks) {
          const title = titles.get(link.contentId);
          if (!title) throw new input.NiceJobsError("Choose a published training resource available in this business area, or remove its link.");
          link.title = title;
        }
      }
      const attachments = data.terms.roles.flatMap(role => (role.resources ?? []).flatMap(resource =>
        resource.kind === "file" ? [{ id: resource.fileId, postingRoleId: role.id }] : []));
      if (attachments.length) {
        const files = await db.niceJobsContentFile.findMany({ where: { companyId: b.company.id, organizationId: data.divisionId,
          id: { in: attachments.map(file => file.id) } }, select: { id: true, postingRoleId: true } });
        const fileRoles = new Map(files.map(file => [file.id, file.postingRoleId]));
        if (attachments.some(file => fileRoles.get(file.id) !== file.postingRoleId))
          throw new input.NiceJobsError("Upload each file for its job in the selected business area.");
      }
      if (data.terms.matching) data.terms.eligibility = matchQualifications(data.terms.matching);
      for (const field of ["compensation", "incentives", "location", "eligibility"] as const) {
        if (previous?.[field] !== data.terms[field]) data.terms[field] = sanitizePlainText(data.terms[field]);
      }
      let opportunity: OpportunityConfiguration | undefined;
      if (data.intent === "publish") {
        await areas(db, b, [data.divisionId, ...(prior && prior.areas[0].divisionId !== data.divisionId ? [prior.areas[0].divisionId] : [])], "nicejobs.job.publish");
        const required = [
          ["company name", data.terms.companyName], ["company description", listing.description], ["job type", data.engagement !== "NOT_CONFIRMED"],
          ["work arrangement", data.terms.workArrangement !== "PENDING"], ["location", data.terms.location],
          ["pay", data.terms.compensation], ["qualifications", data.terms.eligibility],
        ] as const;
        const missing = required.filter(([, value]) => !value).map(([label]) => label);
        if (missing.length) throw new input.NiceJobsError("To publish, enter " + new Intl.ListFormat("en").format(missing) + ".");
        if (data.terms.roles.some(role => !role.title || !role.incentive || !role.slots))
          throw new input.NiceJobsError("Enter a job title, incentive and at least one vacancy slot for every job.");
        const employer = await db.companyProfile.findUniqueOrThrow({ where: { organizationId: b.company.id }, select: { legalName: true } });
        const division = await db.organization.findUniqueOrThrow({ where: { id: data.divisionId }, select: { name: true } });
        if (!employer.legalName) throw new input.NiceJobsError("Add the legal employer name in the company profile before publishing.");
        const manager = await db.person.findUniqueOrThrow({ where: { id: b.ctx.user!.personId! }, select: { id: true, displayName: true } });
        opportunity = postingDisclosure(data, { id: b.company.id, legalName: employer.legalName }, division.name, manager);
      }
      const changes = { ...listing, engagement: data.engagement, configuration: JSON.stringify({ schemaVersion: 1, posting: data.terms, opportunity }) };
      let version;
      if (prior) {
        const locked = await db.niceJobsTemplate.updateMany({ where: { id: prior.templateId, revision: prior.template.revision, status: { not: "ARCHIVED" } },
          data: { revision: { increment: 1 }, ...(opportunity && { visibility: "PUBLIC" }) } });
        if (!locked.count) throw new input.NiceJobsError("This draft changed. Reopen it before saving.");
        const changed = await db.niceJobsVersion.updateMany({ where: { id: prior.id, revision: data.revision, status: "DRAFT", publishedAt: null },
          data: { ...changes, revision: { increment: 1 } } });
        if (!changed.count) throw new input.NiceJobsError("This draft changed. Reopen it before saving.");
        if (prior.areas[0].divisionId !== data.divisionId) {
          await db.niceJobsVersionArea.deleteMany({ where: { versionId: prior.id } });
          await db.niceJobsVersionArea.create({ data: { versionId: prior.id, divisionId: data.divisionId } });
        }
        version = { id: prior.id, revision: data.revision + 1 };
        await audit(db, b, "job.modified", "NiceJobsVersion", version.id, data.divisionId, { fromRevision: data.revision, toRevision: version.revision });
      } else {
        const code = "POST-" + data.postingKey.replaceAll("-", "").slice(0, 16).toUpperCase();
        const template = await db.niceJobsTemplate.createMany({ data: { id: data.postingKey, companyId: b.company.id, productId: b.product.id, code, visibility: "PUBLIC" }, skipDuplicates: true });
        if (!template.count) throw new input.NiceJobsError("This posting form was already saved. Open the job in Job postings.");
        version = await db.niceJobsVersion.create({ data: { templateId: data.postingKey, number: 1, ...changes, areas: { create: { divisionId: data.divisionId } } } });
        await audit(db, b, "job.created", "NiceJobsTemplate", data.postingKey, data.divisionId, { versionId: version.id, number: 1, status: "DRAFT" });
        await audit(db, b, "version.created", "NiceJobsVersion", version.id, data.divisionId, { number: 1 });
      }
      if (opportunity) await applyJobChange(db, b, { ...version, to: "PUBLISHED", reason: "Published from the admin posting form", expectedJourney: data.expectedJourney }, true);
      return { id: version.id, published: !!opportunity };
    });
  }
  async function copyVersionToDraft(db: DB, b: Boundary, v: Awaited<ReturnType<typeof getVersion>>, number: number) {
    const next = await db.niceJobsVersion.create({ data: { templateId: v.templateId, number, title: v.title, description: v.description,
      engagement: v.engagement, context: v.context, configuration: v.configuration, areas: { create: v.areas.map(a => ({ divisionId: a.divisionId })) } } });
    await audit(db, b, "version.created", "NiceJobsVersion", next.id, b.company.id, { fromVersionId: v.id, number });
    return next;
  }
  async function newVersion(userId: string, id: string, revision: number, openForEditing = false) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId), v = await getVersion(db, b, id, "nicejobs.job.edit");
      if (!openForEditing) await b.ctx.requireAccess("nicejobs.job.edit", { organizationId: b.company.id });
      else await getVersion(db, b, id, "nicejobs.job.read");
      if (!v.publishedAt || v.template.status === "ARCHIVED") throw new input.NiceJobsError("A new version requires a published history");
      const working = await db.niceJobsVersion.findFirst({ where: { templateId: v.templateId, publishedAt: null } });
      if (working) {
        if (!openForEditing) throw new input.NiceJobsError("This job already has an unpublished version");
        await getVersion(db,b,working.id,"nicejobs.job.read");
        await getVersion(db,b,working.id,"nicejobs.job.edit");
        return working;
      }
      if (openForEditing && v.id !== v.template.publishedVersionId) throw new input.NiceJobsError("Open the current published version to start a new draft.");
      const lock = await db.niceJobsTemplate.updateMany({ where: { id: v.templateId, revision }, data: { revision: { increment: 1 } } });
      if (lock.count !== 1) throw new input.NiceJobsError("This job changed. Refresh before retrying");
      const last = await db.niceJobsVersion.findFirstOrThrow({ where: { templateId: v.templateId }, orderBy: { number: "desc" }, select: { number: true } });
      return copyVersionToDraft(db, b, v, last.number + 1);
    });
  }
  async function unarchive(userId: string, raw: unknown) {
    const command = input.changeInput.omit({ to: true }).parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId), v = await getVersion(db, b, command.id, "nicejobs.job.edit");
      for (const permission of ["nicejobs.job.edit", "nicejobs.job.archive"]) await b.ctx.requireAccess(permission, { organizationId: b.company.id });
      await areas(db, b, v.areas.map(a => a.divisionId), "nicejobs.job.archive");
      const restored = await db.niceJobsTemplate.updateMany({
        where: { id: v.templateId, revision: command.revision, status: "ARCHIVED", versions: { none: { number: { gt: v.number } } } },
        data: { status: "DRAFT", publishedVersionId: null, revision: { increment: 1 } },
      });
      if (!restored.count) throw new input.NiceJobsError("Open the latest archived version and try again.");
      const draft = v.publishedAt
        ? await copyVersionToDraft(db, b, v, v.number + 1)
        : await db.niceJobsVersion.update({ where: { id: v.id, revision: v.revision, publishedAt: null }, data: { status: "DRAFT", revision: { increment: 1 } } });
      await audit(db, b, "job.unarchived", "NiceJobsVersion", draft.id, b.company.id, {
        templateId: v.templateId, fromVersionId: v.id, from: "ARCHIVED", to: "DRAFT", reason: command.reason,
      });
      return draft;
    });
  }
  async function changeJob(userId: string, raw: unknown, adminWorkspace = false) {
    const command = input.jobChangeInput.parse(raw);
    return client.$transaction(async db => applyJobChange(db, await boundary(db, userId), command, adminWorkspace));
  }
  async function applyJobChange(db: DB, b: Boundary, c: ReturnType<typeof input.jobChangeInput.parse>, adminWorkspace: boolean) {
    const userId = b.ctx.user!.id;
    const key = "nicejobs.job." + ({ REVIEW: "edit", PENDING_VERIFICATION: "edit", APPROVED: "publish", DRAFT: "edit", PUBLISHED: "publish", PAUSED: "pause", ARCHIVED: "archive" }[c.to] ?? "invalid");
    const v = await getVersion(db, b, c.id, key), t = v.template;
    if (c.placementLevels && (!adminWorkspace || t.visibility !== "PUBLIC" || v.engagement === "INDEPENDENT_PARTNER" || v.publishedAt || c.to !== "PUBLISHED"))
      throw new input.NiceJobsError("Choose a destination when publishing a public job.");
    const scopedPosting = adminWorkspace && canUsePostingEditor(v) && !!storedConfiguration(v.configuration)?.posting;
    if (scopedPosting && ["PAUSED", "ARCHIVED"].includes(c.to) && await db.niceJobsVersionArea.count({
      where: { version: { templateId: t.id }, divisionId: { notIn: b.ctx.organizationIds(key) } },
    })) throw new AccessError("Access denied");
    if (!scopedPosting) await b.ctx.requireAccess(key, { organizationId: b.company.id });
    const directPublish = adminWorkspace && v.engagement !== "INDEPENDENT_PARTNER";
    if (t.status === "ARCHIVED") throw new input.NiceJobsError("Archived jobs are read-only");
    const setup = await programmeChecklist(db, b.company.id, v);
    if (setup.required) {
      if (["REVIEW", "PENDING_VERIFICATION", "APPROVED", "PUBLISHED"].includes(c.to) && !setup.ready) throw new input.NiceJobsError(setup.issues.join(" "));
      if (!v.publishedAt && (c.to === "APPROVED" && !["REVIEW", "PENDING_VERIFICATION"].includes(v.status) || c.to === "PUBLISHED" && !directPublish && v.status !== "APPROVED")) throw new input.NiceJobsError("Submit the complete draft for review, then approve it before publication");
      if (c.to === "PUBLISHED" && v.publishedAt && t.publishedVersionId !== v.id) throw new input.NiceJobsError("Only the current published version can be resumed");
      if (c.to === "APPROVED") {
        const configured = input.configuration.parse(JSON.parse(v.configuration!));
        if (configured.programmeSetup?.publicationReviewerUserId !== userId) throw new AccessError("Approval is assigned to a different authorized publication reviewer");
      }
    }
    if (!directPublish && c.to === "PUBLISHED" && t.visibility === "PUBLIC" && !v.publishedAt && v.status !== "APPROVED") {
      throw new input.NiceJobsError("Approve this version before publishing it publicly.");
    }
    if (v.engagement === "INDEPENDENT_PARTNER" && !v.publishedAt && c.to === "PUBLISHED") {
      const latest = v.status === "APPROVED" ? await db.operationalEvent.findFirst({
        where: { entityType: "NiceJobsVersion", entityId: v.id, eventType: { startsWith: "nicejobs.job." },
          status: "SUCCEEDED", organizationId: b.company.id, audit: { result: "SUCCESS" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { eventType: true, createdAt: true, metadata: true, audit: { select: { actorPersonId: true, actorUserId: true } } },
      }) : null;
      if (!currentPartnerApproval(latest, v, userId, b.ctx.user?.personId ?? null)) throw new input.NiceJobsError("A separate authorized human must approve the current partner agreement revision before publication");
    }
    if (["APPROVED", "PUBLISHED"].includes(c.to) && (t.visibility === "PUBLIC" || opportunityProfile(v.configuration))) {
      const configured = v.configuration ? JSON.parse(v.configuration) : null;
      if (configured?.preOfferRequired && !configured.preOffer) throw new input.NiceJobsError("Configure role video, comprehension check and versioned policies before publication");
      const profile = opportunityProfile(v.configuration), issues = publicationIssues(profile, v.description, v.engagement);
      if (profile?.programme || v.engagement === "INDEPENDENT_PARTNER") issues.push(...await partnerProgrammeIssues(db, b.company.id, profile));
      if (issues.length) throw new input.NiceJobsError(issues.join(" "));
      await opportunityReferences(db, b, profile, v.areas.map(area => area.divisionId), scopedPosting);
    }
    if (c.to === "PUBLISHED" && storedConfiguration(v.configuration)?.posting?.matching)
      await areas(db, b, v.areas.map(area => area.divisionId), "nicejobs.offer.issue");
    if (c.to === "PUBLISHED" && t.publishedVersionId && t.publishedVersionId !== v.id) await getVersion(db, b, t.publishedVersionId, key);
    const draftTransition = !v.publishedAt && (v.status === "DRAFT" && ["REVIEW", "PENDING_VERIFICATION", "APPROVED", "PUBLISHED"].includes(c.to) || ["REVIEW", "PENDING_VERIFICATION"].includes(v.status) && ["DRAFT", "APPROVED", "PUBLISHED"].includes(c.to) || v.status === "APPROVED" && ["DRAFT", "PUBLISHED"].includes(c.to));
    if (["DRAFT", "REVIEW", "PENDING_VERIFICATION", "APPROVED"].includes(c.to) || c.to === "PUBLISHED" && !v.publishedAt) {
      if (!draftTransition) throw new input.NiceJobsError("Invalid job transition");
      const result = await db.niceJobsVersion.updateMany({ where: { id: v.id, revision: c.revision, status: v.status, publishedAt: null }, data: { status: c.to, ...(c.to === "PUBLISHED" ? { publishedAt: new Date() } : {}), revision: { increment: 1 } } });
      if (result.count !== 1) throw new input.NiceJobsError("This version changed. Refresh before retrying");
      if (c.to === "PUBLISHED") await db.niceJobsTemplate.update({ where: { id: t.id }, data: { publishedVersionId: v.id, status: "PUBLISHED", revision: { increment: 1 } } });
      else if (!t.publishedVersionId) await db.niceJobsTemplate.update({ where: { id: t.id }, data: { status: c.to, revision: { increment: 1 } } });
    } else {
      if (!(c.to === "PAUSED" && t.status === "PUBLISHED" || c.to === "PUBLISHED" && t.status === "PAUSED" || c.to === "ARCHIVED")) throw new input.NiceJobsError("Invalid job transition");
      if (t.publishedVersionId) await getVersion(db, b, t.publishedVersionId, key);
      const result = await db.niceJobsTemplate.updateMany({ where: { id: t.id, revision: c.revision, status: t.status }, data: { status: c.to, revision: { increment: 1 } } });
      if (result.count !== 1) throw new input.NiceJobsError("This job changed. Refresh before retrying");
    }
    if (c.to === "PUBLISHED" && !v.publishedAt) {
      const config = storedConfiguration(v.configuration);
      const roles = config?.posting?.roles;
      const destinations = roles ?? [{ id: "" }];
      if (c.placementLevels && c.placementLevels.length !== destinations.length)
        throw new input.NiceJobsError("Choose a destination for each job.");
      if (roles || c.placementLevels) {
        const placements = c.placementLevels ? destinations.map((role, i) => ({id: role.id, journeyLevel: c.placementLevels![i]})) : destinations;
        await publishPostingPlacement(db, b.company.id, userId, t.code, placements, c.expectedJourney);
      }
      // New drafts pick up moves and swaps from the live map.
      if (roles?.some(role => role.journeyLevel !== undefined)) {
        for (const role of roles) delete role.journeyLevel;
        await db.niceJobsVersion.update({ where: { id: v.id }, data: { configuration: JSON.stringify(config) } });
      }
    }
    await audit(db, b, "job." + c.to.toLowerCase(), "NiceJobsVersion", v.id, b.company.id, {
      from: v.publishedAt ? t.status : v.status, to: c.to, reason: c.reason, ...(!v.publishedAt && { toRevision: v.revision + 1 }),
    });
  }
  async function jobs(userId: string, raw: unknown = {}, order: "asc" | "desc" = "asc") {
    return client.$transaction(async db => {
      const b = await boundary(db, userId), { q, ids } = query(b, raw, "nicejobs.job.read");
      const template: Prisma.NiceJobsTemplateWhereInput = { companyId: b.company.id, productId: b.product.id, ...(q.jobId ? { id: q.jobId } : {}), ...(q.status && ["PAUSED", "ARCHIVED", "PUBLISHED"].includes(q.status) ? { status: q.status } : q.status ? { status: { not: "ARCHIVED" } } : {}) };
      const text = { contains: q.search, mode: "insensitive" } as const;
      const currentPublication = { publishedFor: { is: template } };
      const versionStatus: Prisma.NiceJobsVersionWhereInput =
        q.status === "PAUSED" || q.status === "PUBLISHED" ? currentPublication
        : q.status === "ARCHIVED" ? { OR: [{ publishedAt: null }, currentPublication] }
        : q.status ? { status: q.status } : {};
      const rows = await db.niceJobsVersion.findMany({
        where: {
          template, ...versionStatus,
          ...(q.search && { AND: [{ OR: [{ title: text }, { template: { code: text } }] }] }),
          areas: {
            some: q.divisionId ? { divisionId: q.divisionId } : {},
            every: { divisionId: { in: ids }, division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" } },
          },
          ...(q.after && { id: order === "desc" ? { lt: q.after } : { gt: q.after } }),
        },
        include: versionInclude, orderBy: { id: order }, take: q.limit + 1,
      });
      return { records: rows.slice(0, q.limit), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null };
    });
  }
  async function detail(userId: string, id: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId), v = await getVersion(db, b, id, "nicejobs.job.read");
      const capabilities: Record<string, boolean> = {};
      for (const action of ["edit", "publish", "pause", "archive"]) capabilities[action] = (await b.ctx.decide("nicejobs.job." + action, { organizationId: b.company.id })).allowed && v.areas.every(a => b.ctx.organizationIds("nicejobs.job." + action).includes(a.divisionId));
      const canRestoreTemplate = capabilities.archive && capabilities.edit;
      if (storedConfiguration(v.configuration)?.posting && canUsePostingEditor(v)) {
        for (const action of ["publish", "pause", "archive"]) capabilities[action] = v.areas.every(a => b.ctx.organizationIds("nicejobs.job." + action).includes(a.divisionId));
      }
      capabilities.unarchive = v.template.status === "ARCHIVED" && canRestoreTemplate &&
        !await db.niceJobsVersion.count({ where: { templateId: v.templateId, number: { gt: v.number } } });
      capabilities.orientation = (await b.ctx.decide("nicejobs.orientation.manage", { organizationId: b.company.id })).allowed && v.areas.every(a => b.ctx.organizationIds("nicejobs.orientation.manage").includes(a.divisionId));
      capabilities.programme = capabilities.edit && (await b.ctx.decide("nicejobs.ojt.configure", { organizationId: b.company.id })).allowed && v.areas.every(a => b.ctx.organizationIds("nicejobs.ojt.configure").includes(a.divisionId));
      const configured = storedConfiguration(v.configuration);
      capabilities.programmeApproval = configured?.programmeSetup?.publicationReviewerUserId === userId;
      const setup = await programmeChecklist(db, b.company.id, v);
      return { version: v, capabilities, setup, publicationIssues: setup.required ? setup.issues : [...publicationIssues(opportunityProfile(v.configuration), v.description, v.engagement), ...(configured?.preOfferRequired && !configured.preOffer ? ["Role video, comprehension check and versioned policies must be configured."] : [])] };
    });
  }
  async function assign(userId: string, raw: unknown) {
    const data = input.assignInput.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await areas(db, b, [data.divisionId], "nicejobs.worker.assign");
      await b.ctx.requireAccess("nicejobs.job.read", { organizationId: data.divisionId });
      const v = await db.niceJobsVersion.findFirst({ where: { id: data.versionId, status: "PUBLISHED", publishedAt: { not: null }, template: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", publishedVersionId: data.versionId }, areas: { some: { divisionId: data.divisionId } } } });
      if (!v) throw new input.NiceJobsError("Assignment requires the current published job in this business area");
      await person(db, b, data.personId, data.divisionId);
      await db.person.update({ where: { id: data.personId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
      if (data.managerId) { if (data.managerId === data.personId) throw new input.NiceJobsError("A worker cannot supervise themselves"); await person(db, b, data.managerId, data.divisionId); }
      const profile = await db.niceJobsWorkerProfile.upsert({ where: { companyId_personId: { companyId: b.company.id, personId: data.personId } }, update: {}, create: { companyId: b.company.id, personId: data.personId } });
      if (await db.niceJobsAssignment.findFirst({ where: { profile: { personId: data.personId }, status: { not: "ENDED" } }, select: { id: true } })) throw new input.NiceJobsError("This person already has an open assignment; multiple-assignment policy is not configured");
      const row = await db.niceJobsAssignment.create({ data: { profileId: profile.id, versionId: v.id, divisionId: data.divisionId, managerId: data.managerId } });
      await audit(db, b, "assignment.created", "NiceJobsAssignment", row.id, data.divisionId, { versionId: v.id, status: row.status, lifecycle: row.lifecycle });
      return row;
    });
  }
  async function transition(userId: string, raw: unknown) {
    const c = input.changeInput.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const row = await db.niceJobsAssignment.findFirst({ where: { id: c.id, profile: { companyId: b.company.id }, version: { template: { companyId: b.company.id, productId: b.product.id } } } });
      if (!row) throw new AccessError("Access denied");
      await areas(db, b, [row.divisionId], "nicejobs.worker.transition");
      const profile = await db.niceJobsWorkerProfile.findUniqueOrThrow({ where: { id: row.profileId }, select: { personId: true } });
      await person(db, b, profile.personId, row.divisionId);
      if (c.to === "ACTIVE") {
        await db.person.update({ where: { id: profile.personId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
        if (await db.niceJobsAssignment.findFirst({ where: { id: { not: row.id }, profile: { personId: profile.personId }, status: { not: "ENDED" } }, select: { id: true } })) throw new input.NiceJobsError("Another open assignment conflicts with activation");
      }
      const allowed: Record<string, string[]> = { APPLICANT: ["APPROVED"], APPROVED: ["OFFERED"], OFFERED: ["OFFER_ACCEPTED"], OFFER_ACCEPTED: ["ORIENTATION"], ORIENTATION: ["OJT"], OJT: ["ACTIVE"], ACTIVE: ["SUSPENDED"], SUSPENDED: ["ACTIVE"] };
      if (!allowed[row.lifecycle]?.includes(c.to)) throw new input.NiceJobsError("Invalid or deferred worker transition");
      const status = c.to === "ACTIVE" ? "ACTIVE" : c.to === "SUSPENDED" ? "SUSPENDED" : row.status;
      const result = await db.niceJobsAssignment.updateMany({ where: { id: row.id, revision: c.revision, lifecycle: row.lifecycle }, data: { lifecycle: c.to, status, revision: { increment: 1 } } });
      if (result.count !== 1) throw new input.NiceJobsError("This assignment changed. Refresh before retrying");
      await audit(db, b, "worker.transitioned", "NiceJobsAssignment", row.id, row.divisionId, { from: row.lifecycle, to: c.to, reason: c.reason });
      if (row.status !== status) await audit(db, b, "assignment.status_changed", "NiceJobsAssignment", row.id, row.divisionId, { from: row.status, to: status });
    });
  }
  async function workforce(userId: string, raw: unknown = {}) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId), { q, ids } = query(b, raw, "nicejobs.worker.read");
      const visible = ids.filter(id => b.ctx.organizationIds("person.read").includes(id));
      if (!visible.length) throw new AccessError("Person visibility is required in this scope");
      const rows = await db.niceJobsAssignment.findMany({ where: { divisionId: q.divisionId ?? { in: visible }, AND: [{ divisionId: { in: visible } }], division: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE" }, profile: { companyId: b.company.id, person: { displayName: { contains: q.search } } }, version: { template: { companyId: b.company.id, productId: b.product.id, ...(q.jobId ? { id: q.jobId } : {}) }, areas: { some: { divisionId: q.divisionId ?? { in: visible } } } }, ...(q.assignmentStatus ? { status: q.assignmentStatus } : {}), ...(q.lifecycle ? { lifecycle: q.lifecycle } : {}), ...(q.after ? { id: { gt: q.after } } : {}) }, select: { id: true, status: true, lifecycle: true, revision: true, startDate: true, endDate: true, createdAt: true, updatedAt: true, division: { select: { id: true, name: true } }, profile: { select: { id: true, person: { select: { id: true, displayName: true } } } }, manager: { select: { displayName: true } }, version: { select: { id: true, title: true, number: true, engagement: true, template: { select: { id: true, code: true, company: { select: { id: true, name: true } } } } } } }, orderBy: { id: "asc" }, take: q.limit + 1 });
      return { records: rows.slice(0, q.limit), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, transitionIds: b.ctx.organizationIds("nicejobs.worker.transition").filter(id => visible.includes(id)) };
    });
  }
  async function options(userId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId), keys = ["nicejobs.job.read", "nicejobs.worker.read", "nicejobs.worker.assign", "nicejobs.job.create"];
      const ids = [...new Set(keys.flatMap(k => b.ctx.organizationIds(k)))];
      if (!ids.length) throw new AccessError("Access denied");
      const divisions = await db.organization.findMany({ where: { id: { in: ids }, parentId: b.company.id, type: "DIVISION", status: "ACTIVE" }, select: { id: true, name: true, slug: true }, take: ids.length, orderBy: { name: "asc" } });
      const createIds = b.ctx.organizationIds("nicejobs.job.create"), canCreate = (await b.ctx.decide("nicejobs.job.create", { organizationId: b.company.id })).allowed && divisions.some(d => createIds.includes(d.id));
      const setting = await db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: b.company.id }, select: { futureChapters: true } });
      const levelJobs = readJourneyPublication(setting?.futureChapters).levelJobs ?? defaultLevelJobs;
      return { companyId: b.company.id, companyName: "AIRA SKILL CITY PRIVATE LIMITED", divisions, createIds, levelJobs, postingEditIds: b.ctx.organizationIds("nicejobs.job.edit"), postingPublishIds: b.ctx.organizationIds("nicejobs.job.publish"), offerIssueIds: b.ctx.organizationIds("nicejobs.offer.issue"), canCreate, canAddBusinessArea: canAddBusinessArea(b), canSeed: canCreate && divisions.filter(d => d.name !== "AIRA Career Hub").every(d => createIds.includes(d.id)) && divisions.length === 4, canSeedOpportunities: canCreate && divisions.length === 4 && divisions.every(d => createIds.includes(d.id)), canSeedLaunch: canCreate && ["aira-startup-school", "aira-skill-studio", "aira-career-hub"].every(slug => divisions.some(d => d.slug === slug && createIds.includes(d.id))), assignIds: b.ctx.organizationIds("nicejobs.worker.assign").filter(id => b.ctx.organizationIds("person.read").includes(id) && b.ctx.organizationIds("nicejobs.job.read").includes(id)), readJobs: b.ctx.organizationIds("nicejobs.job.read").length > 0, readWorkers: b.ctx.organizationIds("nicejobs.worker.read").length > 0 };
    });
  }
  function launchConfiguration(job: ReturnType<typeof initialOpportunities>[number]) {
    return JSON.stringify(input.configuration.parse({ schemaVersion: 1, ...(job.code === "JOB-001" ? { pbaProposal: pbaStartingProposal } : {}), preOfferRequired: true, preOffer: null, opportunity: job.opportunity,
          interview: { enabled: false, type: "ONLINE", duration: 30, evaluationRequired: false, questions: [] },
          offer: { title: job.title + " engagement offer", content: {
            expectations: job.description,
            trainingRequirements: "Complete the approved orientation and ALTT activities. Submit the requested evidence and act on reviewer feedback.",
            restLeave: "Agree your working times with your reviewer. Request an absence or deadline extension in your training workspace.",
            exitConditions: "Contact the Director to request an exit or human review. Verified earnings and any outstanding settlement are reviewed under the accepted incentive policy.",
            terms: "Registration and application are free. Incentives depend on verified outcomes and the published policy."
          } }, application: { fields: [{ key: "motivation", label: "Why are you interested in this opportunity?", type: "TEXTAREA", phase: "SHORT", required: true }, { key: "availability", label: "What is your availability?", type: "TEXT", phase: "DETAILED", required: true }] } }));
  }
  async function launchDraftAreas(db: DB, b: Boundary, slugs: string[]) {
    const editable = (id: string) => ["create", "edit", "read"].every(action => b.ctx.organizationIds("nicejobs.job." + action).includes(id));
    const canonical = await db.organization.findMany({ where: { type: "DIVISION", parentId: b.company.id, slug: { in: slugs }, status: "ACTIVE" },
      select: { id: true, name: true }, orderBy: { id: "asc" } });
    if (canonical.length === slugs.length && canonical.every(area => editable(area.id))) return canonical;
    const career = b.product.division!;
    if (!editable(career.id) || !(await b.ctx.decide("nicejobs.staff.access.manage", { organizationId: career.id })).allowed) return [];
    return db.organization.findMany({where:{id:career.id}, select:{id:true,name:true}});
  }
  async function createLaunchDraft(userId: string, code: string, selectedAreas: string[]) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const employer = await db.companyProfile.findUniqueOrThrow({ where: { organizationId: b.company.id } });
      if (!employer.legalName) throw new input.NiceJobsError("Add a legal employer name before creating a launch job.");
      const job = initialOpportunities(b.company.id, employer.legalName).find(role => role.code === code);
      if (!job) throw new input.NiceJobsError("Choose a launch job.");
      const divisions = await launchDraftAreas(db, b, job.slugs);
      if (!divisions.length || selectedAreas.length !== divisions.length || !divisions.every(d => selectedAreas.includes(d.id))) throw new AccessError("Job setup scope changed");
      // Serialize the first draft and retries before claiming this catalogue code.
      await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${b.company.id} FOR UPDATE`;
      const existing = await db.niceJobsTemplate.findUnique({ where: { companyId_code: {companyId:b.company.id, code} } });
      if (existing && (existing.productId !== b.product.id || existing.status === "ARCHIVED")) throw new input.NiceJobsError("Reopen job setup to view the current job.");
      if (existing) {
        const latest = await db.niceJobsVersion.findFirst({where:{templateId:existing.id},orderBy:{number:"desc"}});
        if (latest) {
          await getVersion(db,b,latest.id,"nicejobs.job.read");
          await getVersion(db,b,latest.id,"nicejobs.job.edit");
          if (latest.status !== "DRAFT" || latest.publishedAt) throw new input.NiceJobsError("Reopen job setup to view the current version.");
          return latest;
        }
      }
      const template = existing ?? await db.niceJobsTemplate.create({data:{companyId:b.company.id, productId:b.product.id, code, visibility:"PUBLIC"}});
      const draft = await db.niceJobsVersion.create({data:{templateId:template.id, number:1, title:job.title, description:job.description,
        engagement:job.engagement, configuration:launchConfiguration(job), areas:{create:divisions.map(d => ({divisionId:d.id}))}}});
      await audit(db,b,"opportunity.draft_configured","NiceJobsVersion",draft.id,b.company.id,{code, templateId:template.id, status:"DRAFT"});
      return draft;
    });
  }
  async function availableLaunchDrafts(userId: string, divisionId?: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      const definitions = initialOpportunities(b.company.id, "");
      const claimed = await db.niceJobsTemplate.findMany({
        where: { companyId: b.company.id, code: { in: definitions.map(role => role.code) } },
        select: { code: true, productId: true, status: true, _count: { select: { versions: true } } },
      });
      const choices = [];
      for (const role of definitions) {
        const template = claimed.find(row => row.code === role.code);
        if (template && (template.productId !== b.product.id || template.status === "ARCHIVED" || template._count.versions > 0)) continue;
        const areas = await launchDraftAreas(db, b, role.slugs);
        if (areas.length && (!divisionId || areas.some(area => area.id === divisionId))) {
          choices.push({ code: role.code, title: role.title, areas });
        }
      }
      return choices;
    });
  }
  async function people(userId: string, divisionId: string, search = "", after?: string) {
    const q = input.listInput.parse({ search, after });
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await areas(db, b, [divisionId], "nicejobs.worker.assign");
      await b.ctx.requireAccess("person.read", { organizationId: divisionId });
      const path = ancestry(b.ctx.nodes, divisionId).map(n => n.id);
      const rows = await db.person.findMany({ where: { status: "ACTIVE", displayName: { contains: q.search }, ...(q.after ? { id: { gt: q.after } } : {}), memberships: { some: { ...activeMembershipWhere(), projectId: null, OR: [{ organizationId: divisionId }, { organizationId: { in: path }, scope: "DESCENDANTS" }] } } }, select: { id: true, displayName: true }, orderBy: { id: "asc" }, take: 26 });
      return { records: rows.slice(0, 25), nextCursor: rows.length > 25 ? rows[24].id : null };
    });
  }
  async function seedInitialOpportunities(userId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await b.ctx.requireAccess("nicejobs.job.create", { organizationId: b.company.id });
      const legalName = (await db.companyProfile.findUniqueOrThrow({ where: { organizationId: b.company.id } })).legalName;
      if (!legalName) throw new input.NiceJobsUnavailable("Canonical employer unavailable");
      const rows = [];
      for (const job of initialOpportunities(b.company.id, legalName)) {
        const divisions = await db.organization.findMany({ where: { slug: { in: job.slugs }, parentId: b.company.id, type: "DIVISION", status: "ACTIVE" }, select: { id: true }, take: 12 });
        if (divisions.length !== job.slugs.length) throw new input.NiceJobsUnavailable("Canonical opportunity scope unavailable");
        await areas(db, b, divisions.map(division => division.id), "nicejobs.job.create");
        const template = await db.niceJobsTemplate.findUnique({ where: { companyId_code: { companyId: b.company.id, code: job.code } } });
        if (template && template.productId !== b.product.id) throw new input.NiceJobsError("Initial catalogue code conflicts with an existing product");
        const previous = template ? await db.niceJobsVersion.findFirst({ where: { templateId: template.id }, orderBy: { number: "desc" } }) : null;
        if (previous && opportunityProfile(previous.configuration)) { rows.push(previous); continue; }
        const legacyStub = previous?.title === "Academic Advisor \u2014 Junior" && previous.status === "DRAFT" && previous.revision === 0 && !previous.publishedAt && !previous.description && !previous.configuration && !previous.context;
        if (previous && !legacyStub && !previous.publishedAt) throw new input.NiceJobsError("An existing draft contains work. Review it before initializing this catalogue entry.");
        const configuration = launchConfiguration(job);
        let row;
        if (legacyStub && previous && template) {
          await b.ctx.requireAccess("nicejobs.job.edit", { organizationId: b.company.id });
          await areas(db, b, divisions.map(division => division.id), "nicejobs.job.edit");
          const changed = await db.niceJobsVersion.updateMany({ where: { id: previous.id, revision: 0, status: "DRAFT", publishedAt: null }, data: { title: job.title, description: job.description, engagement: job.engagement, configuration, revision: { increment: 1 } } });
          if (changed.count !== 1) throw new input.NiceJobsError("Catalogue draft changed. Refresh before retrying.");
          row = await db.niceJobsVersion.findUniqueOrThrow({ where: { id: previous.id } });
        } else {
          const target = template ?? await db.niceJobsTemplate.create({ data: { companyId: b.company.id, productId: b.product.id, code: job.code, visibility: "PUBLIC" } });
          row = await db.niceJobsVersion.create({ data: { templateId: target.id, number: (previous?.number ?? 0) + 1, title: job.title, description: job.description, engagement: job.engagement, configuration, areas: { create: divisions.map(division => ({ divisionId: division.id })) } } });
          if (!template) await audit(db, b, "job.created", "NiceJobsTemplate", target.id, b.company.id, { source: "OWNER_SUPPLIED_OPPORTUNITY", status: "DRAFT" });
        }
        await audit(db, b, "opportunity.draft_configured", "NiceJobsVersion", row.id, b.company.id, { source: "OWNER_SUPPLIED_OPPORTUNITY", pendingPublication: true });
        rows.push(row);
      }
      return rows;
    });
  }
  async function opportunityOptions(userId: string, versionId: string, search = "") {
    const q = input.listInput.parse({ search });
    return client.$transaction(async db => {
      const b = await boundary(db, userId), version = await getVersion(db, b, versionId, "nicejobs.job.edit");
      const company = await db.companyProfile.findUniqueOrThrow({ where: { organizationId: b.company.id }, select: { legalName: true } });
      const brands = await db.brand.findMany({ where: { organizationId: b.company.id, status: "ACTIVE" }, select: { id: true, name: true }, take: 50, orderBy: { name: "asc" } });
      const divisionIds = version.areas.map(area => area.divisionId);
      const readable = divisionIds.every(id => b.ctx.organizationIds("person.read").includes(id));
      const paths = divisionIds.map(id => ancestry(b.ctx.nodes, id).map(node => node.id));
      const profile = opportunityProfile(version.configuration);
      const programmes = profile?.brandId ? await db.program.findMany({ where: { companyOrganizationId: b.company.id, brandId: profile.brandId }, select: { id: true, name: true, status: true, organizationId: true, updatedAt: true, metadata: true, priceMinor: true, currency: true }, orderBy: { name: "asc" }, take: 100 }) : [];
      const terms = programmes.length ? await db.executiveRecord.findMany({ where: { kind: "STARTUP_COMMERCIAL_TERMS", status: "APPROVED", organizationId: { in: [...new Set(programmes.map(program => program.organizationId))] } }, select: { id: true, title: true, payload: true }, take: 100 }) : [];
      const managerWhere: Prisma.PersonWhereInput = { status: "ACTIVE", AND: divisionIds.map((id, index) => ({ memberships: { some: { ...activeMembershipWhere(), projectId: null, OR: [{ organizationId: id }, { organizationId: { in: paths[index] }, scope: "DESCENDANTS" }] } } })) };
      const managers = readable ? await db.person.findMany({ where: { ...managerWhere, displayName: { contains: q.search } }, select: { id: true, displayName: true }, take: 25, orderBy: { displayName: "asc" } }) : [];
      if (readable && profile?.reportingManager.personId && !managers.some(person => person.id === profile.reportingManager.personId)) {
        const selected = await db.person.findFirst({ where: { ...managerWhere, id: profile.reportingManager.personId }, select: { id: true, displayName: true } });
        if (selected) managers.push(selected);
      }
      const saved = storedConfiguration(version.configuration);
      const selected = saved?.programmeSetup ? [saved.programmeSetup.managerUserId, saved.programmeSetup.publicationReviewerUserId, saved.programmeSetup.ojtReviewerUserId, saved.programmeSetup.readinessReviewerUserId].filter((id): id is string => !!id) : [];
      const accounts = readable ? await db.user.findMany({ where: { status: "ACTIVE", person: { ...managerWhere, displayName: { contains: q.search } } }, select: { id: true, person: { select: { displayName: true } } }, orderBy: { id: "asc" }, take: 25 }) : [];
      if (readable) for (const id of new Set(selected)) if (!accounts.some(account => account.id === id)) {
        const account = await db.user.findFirst({ where: { id, status: "ACTIVE", person: managerWhere }, select: { id: true, person: { select: { displayName: true } } } });
        if (account) accounts.push(account);
      }
      return { companyId: b.company.id, legalName: company.legalName, brands, managers, programmes, terms: terms.flatMap(record => { try { const payload = parseCommercialTerms(record.payload); const program = programmes.find(program => program.id === payload.programId); return payload.issuerCompanyId === b.company.id && payload.brandId === profile?.brandId && program && termsMatchProgram(program, payload) && payload.paymentConditions && payload.refundRules ? [{ id: record.id, name: record.title, programId: payload.programId, feeMinor: payload.feeMinor, currency: payload.currency, taxBasisPoints: payload.taxBasisPoints, paymentConditions: payload.paymentConditions, refundRules: payload.refundRules }] : []; } catch { return []; } }), accounts: accounts.map(account => ({ id: account.id, displayName: account.person!.displayName })) };
    });
  }
  async function visibility(userId: string, raw: unknown) {
    const c = input.changeInput.parse(raw);
    if (!["PUBLIC", "INTERNAL"].includes(c.to)) throw new input.NiceJobsError("Invalid audience");
    return client.$transaction(async db => {
      const b = await boundary(db, userId), v = await getVersion(db, b, c.id, "nicejobs.job.publish");
      await b.ctx.requireAccess("nicejobs.job.publish", { organizationId: b.company.id });
      if (v.publishedAt || v.template.publishedVersionId || !["DRAFT", "REVIEW", "PENDING_VERIFICATION"].includes(v.template.status)) throw new input.NiceJobsError("Only an unpublished job audience can be changed");
      const changed = await db.niceJobsTemplate.updateMany({ where: { id: v.templateId, revision: c.revision, publishedVersionId: null, visibility: v.template.visibility }, data: { visibility: c.to, revision: { increment: 1 } } });
      if (changed.count !== 1) throw new input.NiceJobsError("This job changed. Refresh before retrying");
      await audit(db, b, "job.audience_changed", "NiceJobsTemplate", v.templateId, b.company.id, { from: v.template.visibility, to: c.to, reason: c.reason });
    });
  }
  async function trainingResources(userId: string, versionId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db,userId), v = await getVersion(db,b,versionId,"nicejobs.job.edit"), now = new Date();
      const orgs = [b.company.id,...v.areas.map(a=>a.divisionId)].filter(id=>b.ctx.organizationIds("nicejobs.knowledge.read").includes(id));
      const records = await db.niceJobsKnowledgeVersion.findMany({where:{content:{companyId:b.company.id,kind:"RESOURCE"},organizationId:{in:orgs},visibility:"WORKER",status:"PUBLISHED",current:true,privateReference:{not:null},resourceType:{in:["PDF","IMAGE","VIDEO","AUDIO"]},AND:[{OR:[{effectiveAt:null},{effectiveAt:{lte:now}}]},{OR:[{expiresAt:null},{expiresAt:{gt:now}}]}],OR:[{audience:"COMPANY",organizationId:b.company.id},{audience:"DIVISION",organizationId:{in:v.areas.map(a=>a.divisionId)}},{audience:"JOB",jobId:v.templateId},{audience:"JOB_VERSION",jobVersionId:v.id}]},select:{id:true,title:true,number:true,resourceType:true,privateReference:true,organizationId:true},orderBy:{title:"asc"},take:50});
      const files = await db.niceJobsContentFile.findMany({where:{id:{in:records.flatMap(r=>r.privateReference?[r.privateReference]:[])},companyId:b.company.id,organizationId:{in:orgs}},select:{id:true,organizationId:true},take:50});
      return records.filter(r=>files.some(f=>f.id===r.privateReference && f.organizationId===r.organizationId)).map(r=>({id:r.id,name:r.title+" / v"+r.number,type:r.resourceType!}));
    });
  }
  return { create, editListing, createLaunchDraft, savePosting, postingFile, postingLibrary, addBusinessArea, edit, newVersion, unarchive, changeJob, jobs, detail, assign, transition, workforce, options, availableLaunchDrafts, seedKnown: seedInitialOpportunities, seedInitialOpportunities, opportunityOptions, people, visibility, trainingResources };
}
export const niceJobsService = createNiceJobsService();
