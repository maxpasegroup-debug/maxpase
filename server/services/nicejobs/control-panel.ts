import { readJourneyPublication } from "./future-chapters";
import { launchOpportunities, launchRoleCodes } from "./in-house-opportunity";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { isJobTrainingView, niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createEmployeeService } from "./employee";
import { toolAuthority } from "@server/services/sia/context";
import { configuredProvider } from "@server/services/sia/provider";
import { boundedRead } from "@server/services/domain/query-bounds";
import { configuredTrainingPlan } from "./training-programme";
import { curriculumIssues } from "./curriculum";
import { opportunityProfile } from "./opportunity-configuration";
import { createRegistryDetails } from "./registry-details";
import { vacancyPermissions } from "./programme-vacancies";
import { managementDivisionIds } from "./management-scope";

const scopeInput = z.object({ companyId: z.string().min(1).max(200).optional(), divisionId: z.string().min(1).max(200).optional() }).strict();
export function createNiceJobsControlPanel(client: PrismaClient = prisma) {
  async function managementScope(userId: string, raw: unknown) {
    const scope = scopeInput.parse(raw), b = await createEmployeeService(client).internal.boundary(client, userId);
    if (scope.companyId && scope.companyId !== b.company.id) throw new AccessError("Company unavailable");
    const divisionIds = (...permissions: string[]) => managementDivisionIds(b.ctx, b.company.id, scope.divisionId, ...permissions);
    return { scope, b, divisionIds };
  }
  async function navigation(userId: string, raw: unknown = {}, realm = "jobs") {
    const { scope, b, divisionIds } = await managementScope(userId, raw);
    const careerId = b.product.divisionId;
    const trainingOnly = realm === "jobs" && !divisionIds("nicejobs.job.read").length && divisionIds("nicejobs.onboarding.read").length > 0;
    const canReadProgrammeVersions = divisionIds("nicejobs.job.read", "nicejobs.onboarding.read").length > 0;
    const canArrangeJourney = !!careerId && divisionIds("nicejobs.job.read").length > 0 &&
      b.ctx.organizationIds("organization.read").includes(careerId) && (await b.ctx.decide("nicejobs.job.publish", { organizationId: careerId })).allowed;
    const canReadJobLevels = canArrangeJourney || (!!careerId && b.ctx.organizationIds("organization.read").includes(careerId)
      && divisionIds("nicejobs.job.read", "nicejobs.onboarding.read").includes(careerId));
    const careerViews = new Set(["registration-review", "registered-participants", "staff-access", "admin-permissions", "mentor-control", "participant-support-queue"]);
    const groups = niceJobsControlGroups.map(g => ({ key: g.key, label: g.label, entries: g.entries.filter(([view, , ...permissions]) => {
      if (view === "templates" && trainingOnly) return true;
      if (realm === "jobs" && (view === "applications" || isJobTrainingView(view))) return false;
      if (view === "programme-admissions") return realm !== "jobs" && b.ctx.isNiceJobsOwner;
      if (view === "programme-management") return realm !== "jobs" && (canReadProgrammeVersions || canArrangeJourney);
      const ids = divisionIds(...permissions);
      return careerViews.has(view) ? !!b.product.divisionId && ids.includes(b.product.divisionId) : ids.length > 0;
    }).map(([view, label]) => ({ view, label })) })).filter(g => g.entries.length);
    if (!groups.length) throw new AccessError("Management scope unavailable");
    const division = scope.divisionId ? await client.organization.findUniqueOrThrow({ where: { id: scope.divisionId }, select: { name: true } }) : null;
    return { isNiceJobsOwner: b.ctx.isNiceJobsOwner, trainingOnly, company: b.company.name, companyId: b.company.id, divisionId: scope.divisionId ?? null, division: division?.name ?? "Authorized business areas", groups, canReadProgrammeVersions, canArrangeJourney, canReadJobLevels };
  }
  const { companyRegistry, updateRegistry } = createRegistryDetails(client);
  async function productRegistry(userId: string, raw: unknown = {}) {
    const { b, divisionIds } = await managementScope(userId, raw);
    const ids = divisionIds("nicejobs.job.read");
    if (!ids.length) throw new AccessError("Product registry unavailable");
    const canReadProducts = b.ctx.organizationIds("product.read").includes(b.company.id);
    const programmeIds = divisionIds("nicejobs.job.read", "program.read");
    const vacancyEditors = divisionIds(...vacancyPermissions);
    const [products, programmes] = await Promise.all([
      boundedRead(take => client.product.findMany({
        where: { organizationId: b.company.id, divisionId: { in: ids }, ...(canReadProducts ? {} : { id: b.product.id }) },
        select: { id: true, name: true, description: true, type: true, lifecycle: true, division: { select: { name: true } } },
        orderBy: { name: "asc" }, take
      })),
      programmeIds.length ? boundedRead(take => client.program.findMany({
        where: { companyOrganizationId: b.company.id, organizationId: { in: programmeIds }, status: { not: "ARCHIVED" } },
        select: {
          id: true, name: true, description: true, status: true, kind: true, durationDays: true, capacity: true,
          productId: true, organizationId: true, niceJobsVacancy: { select: { count: true } }, division: { select: { name: true } },
        }, orderBy: { name: "asc" }, take
      })) : null
    ]);
    const visibleProducts = new Map(products.map(product => [product.id, product.name]));
    return {
      products,
      programmes: programmes?.map(({ productId, niceJobsVacancy, ...programme }) => ({
        ...programme, vacancyCount: niceJobsVacancy?.count ?? null, canEditVacancy: vacancyEditors.includes(programme.organizationId), productName: productId ? visibleProducts.get(productId) ?? null : null,
      })) ?? null,
    };
  }
  async function programmes(userId: string, raw: unknown, after?: unknown) {
    const { scope, b, divisionIds } = await managementScope(userId, raw);
    const ids = divisionIds("nicejobs.job.read", "nicejobs.onboarding.read");
    if (!ids.length) throw new AccessError("Programme management unavailable.");
    const cursor = z.string().min(1).max(200).optional().parse(after);
    const scopeFilter = {
      template: { companyId: b.company.id, productId: b.product.id },
      areas: { some: { divisionId: scope.divisionId }, every: { divisionId: { in: ids }, division: { status: "ACTIVE" } } },
    } satisfies Prisma.NiceJobsVersionWhereInput;
    const careerVisible = !!b.product.divisionId && ids.includes(b.product.divisionId);
    const settings = careerVisible ? await client.niceJobsPortalSetting.findFirst({where:{id:"nice-jobs",companyId:b.company.id},select:{futureChapters:true}}) : null;
    const assigned = readJourneyPublication(settings?.futureChapters).levelJobs;
    const codes = assigned ? assigned.filter((code): code is string => !!code) : launchRoleCodes;
    const [records, published] = await Promise.all([
      client.niceJobsVersion.findMany({
        where: { ...scopeFilter, ...(cursor && { id: { gt: cursor } }) },
        select: { id: true, number: true, status: true, publishedAt: true, title: true, configuration: true, template: { select: { code: true, status: true } } },
        orderBy: { id: "asc" }, take: 26,
      }),
      careerVisible ? client.niceJobsVersion.findMany({
        where: {
          ...scopeFilter,
          status: "PUBLISHED",
          publishedFor: { is: { ...scopeFilter.template, code: { in: codes }, status: "PUBLISHED", visibility: "PUBLIC" } },
        },
        select: { id: true, templateId: true, configuration: true, title: true, template: { select: { code: true } } },
      }) : [],
    ]);
    const templates = assigned ? codes.map((code, index) => {
      const launch = launchOpportunities.find(item => item.code === code);
      const name = published.find(row => row.template.code === code)?.title ?? launch?.name ?? "Job opportunity";
      return {code, name, role:launch?.role ?? name, order:index};
    }) : launchOpportunities;
    const opportunityChapters = templates.map(template => {
      const version = published.find(row => row.template.code === template.code);
      const definition = version ? opportunityProfile(version.configuration)?.journey : null;
      return {
        code: template.code,
        title: definition?.title ?? template.name,
        role: version?.title ?? template.role,
        order: assigned ? template.order : definition?.order ?? template.order,
        versionId: version?.id, ...(version && { templateId: version.templateId }),
      };
    }).sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
    const rows = records.slice(0, 25).map(record => {
      const plan = configuredTrainingPlan(record.configuration);
      const ojt = plan.ojt;
      return { id: record.id, title: record.title, number: record.number, code: record.template.code,
        status: record.template.status === "ARCHIVED" ? "ARCHIVED" : record.status, draft: !record.publishedAt && record.status === "DRAFT" && record.template.status !== "ARCHIVED",
        journey: opportunityProfile(record.configuration)?.journey, lessons: plan.orientation?.modules.reduce((sum, m) => sum + m.lessons.length, 0) ?? 0,
        activities: ojt?.stages.reduce((sum, stage) => sum + stage.activities.length, 0) ?? 0,
        modules: plan.orientation?.modules.length ?? 0, stages: ojt?.stages.length ?? 0,
        curriculum: !!ojt?.curriculum, curriculumIssues: ojt?.curriculum ? curriculumIssues(ojt).length : null,
        readiness: !!plan.readiness, durationDays: ojt?.durationDays ?? null,
        stageTitles: ojt?.stages.map(stage => stage.title) ?? [] };
    });
    return { rows, next: records.length > 25 ? rows[24].id : null, careerVisible, opportunityChapters };
  }
  async function assistance(userId: string, raw: unknown = {}, training=false) {
    const nav = await navigation(userId, raw), organizationId = nav.divisionId ?? nav.companyId;
    if (configuredProvider().name === "UNAVAILABLE") return { state: "NOT_CONFIGURED" as const, siaId: null, organizationId };
    const key=training?"get_training_management":"get_workforce_command",permissionKey=training?"nicejobs.onboarding.read":"nicejobs.command.read";
    const identities = await client.siaIdentity.findMany({ where: { status: "ACTIVE", tools: { some: { key, enabled: true, permissionKey } } }, select: { id: true }, orderBy: { id: "asc" }, take: 10 });
    for (const identity of identities) {
      try {
        await toolAuthority(client, userId, { siaId: identity.id, organizationId }, key);
        return { state: "AVAILABLE" as const, siaId: identity.id, organizationId };
      } catch (error) { if (!(error instanceof AccessError)) throw error; }
    }
    return { state: identities.length ? "NOT_AUTHORIZED" as const : "NOT_CONFIGURED" as const, siaId: null, organizationId };
  }
  return { navigation, companyRegistry, updateRegistry, productRegistry, assistance, programmes };
}
export const niceJobsControlPanel = createNiceJobsControlPanel();
