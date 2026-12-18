import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { isHttpsResource } from "@server/services/security/urls";
import { isTimezone } from "@client/lib/timezone";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { storedConfiguration } from "./programme-checklist";
import { applicationService } from "./applications";
import { createEmployeeService } from "./employee";
import { managementDivisionIds } from "./management-scope";
import { NiceJobsError } from "./input";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Choose a valid time");
const read = "nicejobs.onboarding.read";
const manage = "nicejobs.orientation.manage";
const pageSize = 25;
const order = [{ startsAt: "desc" }, { id: "desc" }] as const;
type Boundary = Awaited<ReturnType<ReturnType<typeof createEmployeeService>["internal"]["boundary"]>>;

export type SessionPosting = { versionId: string; jobKey: string; divisionIds: string[] };
const versionId = z.string().min(1).max(200);
const jobKey = z.string().trim().min(1).max(200);

export const trainingSessionInput = z.object({
  id: z.uuid().optional(),
  revision: z.number().int().min(0).optional(),
  divisionId: z.string().min(1).max(200),
  versionId, jobKey,
  title: plainText(200, 1),
  description: plainText(4000).nullable().optional(),
  facilitator: plainText(160).nullable().optional(),
  startDate: date,
  startTime: time,
  endDate: date,
  endTime: time,
  timezone: z.string().max(100).refine(isTimezone, "Choose a valid timezone"),
  location: plainText(300).nullable().optional(),
  joinUrl: z.string().trim().max(2048).refine(isHttpsResource, "Use an HTTPS link for the online session").nullable().optional(),
  capacity: z.number().int().min(1).max(100000).nullable().optional(),
}).strict();

// Convert a wall-clock date and time in an IANA timezone to the UTC instant stored in the database.
export function zonedInstant(dateValue: string, timeValue: string, timezone: string) {
  const naive = Date.parse(`${dateValue}T${timeValue}:00Z`);
  if (Number.isNaN(naive)) throw new NiceJobsError("Choose a valid session date and time");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(naive));
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const represented = Date.parse(`${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}:${value.second}Z`);
  if (Number.isNaN(represented)) throw new NiceJobsError("Choose a valid session date and time");
  return new Date(naive - (represented - naive));
}

export function createTrainingSessions(client: PrismaClient = prisma, now: () => Date = () => new Date()) {
  const employee = createEmployeeService(client).internal;

  function pagination(after?: string) {
    return { orderBy: [...order], take: pageSize + 1, ...(after && z.uuid().safeParse(after).success ? { cursor: { id: after }, skip: 1 } : {}) };
  }

  async function levelAreas(db: Prisma.TransactionClient, b: Boundary, level: Pick<SessionPosting, "versionId" | "jobKey">, allowed: string[]) {
    if (!allowed.length || !level.versionId || !level.jobKey) return [];
    const version = await db.niceJobsVersion.findFirst({
      where: { id: level.versionId, publishedAt: { not: null },
        publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: { in: ["PUBLISHED", "PAUSED"] } } } },
      select: { configuration: true, template: { select: { code: true } },
        areas: { where: { divisionId: { in: allowed }, division: { status: "ACTIVE" } }, select: { divisionId: true } } },
    });
    if (!version) return [];
    const config = storedConfiguration(version.configuration);
    if (version.configuration && !config) return [];
    const roles = config?.posting?.roles;
    const matches = roles?.length ? roles.some(role => journeyJobKey(version.template.code, role.id) === level.jobKey)
      : version.template.code === level.jobKey;
    return matches ? version.areas.map(area => area.divisionId) : [];
  }

  async function management(userId: string, divisionId: string | undefined, after: string | undefined, posting: SessionPosting) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const readable = managementDivisionIds(b.ctx, b.company.id, divisionId, read).filter(id => posting.divisionIds.includes(id));
      const areas = await levelAreas(db, b, posting, readable);
      const editable = managementDivisionIds(b.ctx, b.company.id, divisionId, read, manage).filter(id => areas.includes(id));
      const records = areas.length ? await db.niceJobsTrainingSession.findMany({
        where: { versionId: posting.versionId, jobKey: posting.jobKey, divisionId: { in: areas } },
        include: { division: { select: { name: true } } },
        ...pagination(after),
      }) : [];
      const options = editable.length ? await db.organization.findMany({
        where: { id: { in: editable }, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" },
      }) : [];
      return {
        rows: records.slice(0, pageSize), next: records.length > pageSize ? records[pageSize - 1].id : undefined,
        canManage: options.length > 0, areas: options,
      };
    });
  }

  async function detail(userId: string, id: string, posting: SessionPosting) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const readable = managementDivisionIds(b.ctx, b.company.id, undefined, read).filter(area => posting.divisionIds.includes(area));
      const areas = await levelAreas(db, b, posting, readable);
      if (!areas.length) return null;
      return db.niceJobsTrainingSession.findFirst({
        where: { id, versionId: posting.versionId, jobKey: posting.jobKey, divisionId: { in: areas } },
      });
    });
  }

  async function upcoming(userId: string, limit: number, job: { key: string; versionId: string }, after?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const published = await applicationService.internal.unlockedJob(db, b, job.key);
      if (!published || published.id !== job.versionId) return [];
      return db.niceJobsTrainingSession.findMany({
        where: { status: "SCHEDULED", endsAt: { gte: now() }, versionId: published.id, jobKey: job.key,
          divisionId: { in: published.areas.map(area => area.divisionId) } },
        select: {
          id: true, title: true, description: true, facilitator: true, startsAt: true, endsAt: true, timezone: true,
          location: true, joinUrl: true, capacity: true,
          division: { select: { name: true } }, version: { select: { title: true, template: { select: { code: true } } } },
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: limit,
        ...(after && z.uuid().safeParse(after).success ? { cursor: { id: after }, skip: 1 } : {}),
      });
    });
  }

  async function save(userId: string, raw: unknown) {
    const input = trainingSessionInput.parse(raw);
    const startsAt = zonedInstant(input.startDate, input.startTime, input.timezone);
    const endsAt = zonedInstant(input.endDate, input.endTime, input.timezone);
    if (endsAt <= startsAt) throw new NiceJobsError("The session must end after it starts");
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const areas = await levelAreas(db, b, input, managementDivisionIds(b.ctx, b.company.id, undefined, read, manage));
      if (!areas.includes(input.divisionId)) throw new AccessError("You cannot schedule training for this job level in this business area.");
      const data = {
        divisionId: input.divisionId, versionId: input.versionId, jobKey: input.jobKey, title: input.title,
        description: input.description ?? null, facilitator: input.facilitator ?? null,
        startsAt, endsAt, timezone: input.timezone, location: input.location ?? null,
        joinUrl: input.joinUrl ?? null, capacity: input.capacity ?? null,
      };
      if (input.id) {
        const changed = await db.niceJobsTrainingSession.updateMany({
          where: { id: input.id, versionId: input.versionId, jobKey: input.jobKey, divisionId: { in: areas }, revision: input.revision ?? 0, status: "SCHEDULED" },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!changed.count) throw new NiceJobsError("This session changed or is no longer editable. Refresh the list.");
        return { id: input.id };
      }
      return db.niceJobsTrainingSession.create({ data: { ...data, authorId: userId }, select: { id: true } });
    });
  }

  async function cancel(userId: string, raw: unknown) {
    const input = z.object({ id: z.uuid(), versionId, jobKey, revision: z.number().int().min(0) }).strict().parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const areas = await levelAreas(db, b, input, managementDivisionIds(b.ctx, b.company.id, undefined, read, manage));
      const changed = await db.niceJobsTrainingSession.updateMany({
        where: { id: input.id, versionId: input.versionId, jobKey: input.jobKey, divisionId: { in: areas }, revision: input.revision, status: "SCHEDULED" },
        data: { status: "CANCELLED", revision: { increment: 1 } },
      });
      if (!changed.count) throw new NiceJobsError("This session changed or is no longer cancellable. Refresh the list.");
    });
  }

  return { management, detail, upcoming, save, cancel };
}

export const trainingSessions = createTrainingSessions();
