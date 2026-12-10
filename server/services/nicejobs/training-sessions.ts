import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { isHttpsResource } from "@server/services/security/urls";
import { isTimezone } from "@client/lib/timezone";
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

export const trainingSessionInput = z.object({
  id: z.uuid().optional(),
  revision: z.number().int().min(0).optional(),
  divisionId: z.string().min(1).max(200),
  versionId: z.uuid().nullable().optional(),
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

  async function managedAreas(b: Boundary, divisionId?: string, permission?: string) {
    return permission ? managementDivisionIds(b.ctx, b.company.id, divisionId, read, permission) : managementDivisionIds(b.ctx, b.company.id, divisionId, read);
  }

  async function management(userId: string, divisionId?: string, after?: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = await managedAreas(b, divisionId);
      const editable = await managedAreas(b, divisionId, manage);
      const records = areas.length ? await db.niceJobsTrainingSession.findMany({
        where: { divisionId: { in: areas } },
        include: { division: { select: { name: true } }, version: { select: { id: true, title: true, number: true, template: { select: { code: true } } } } },
        ...pagination(after),
      }) : [];
      const [options, versions] = editable.length ? await Promise.all([
        db.organization.findMany({ where: { id: { in: editable }, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        db.niceJobsVersion.findMany({
          where: { template: { companyId: b.company.id, productId: b.product.id }, areas: { some: { divisionId: { in: editable } } } },
          select: { id: true, title: true, number: true, status: true, template: { select: { code: true } } },
          orderBy: [{ templateId: "asc" }, { number: "desc" }], take: 100,
        }),
      ]) : [[], []];
      return {
        rows: records.slice(0, pageSize), next: records.length > pageSize ? records[pageSize - 1].id : undefined,
        canManage: editable.length > 0, areas: options,
        versions: versions.map(row => ({ id: row.id, title: row.title, code: row.template.code, number: row.number, status: row.status })),
      };
    });
  }

  async function detail(userId: string, id: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const areas = await managedAreas(b);
      if (!areas.length) return null;
      return db.niceJobsTrainingSession.findFirst({
        where: { id, divisionId: { in: areas } },
        include: { division: { select: { name: true } }, version: { select: { id: true, title: true, number: true, template: { select: { code: true } } } } },
      });
    });
  }

  async function upcoming(userId: string, limit = 6) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const [enrollments, assignments] = await Promise.all([
        db.niceJobsOnboarding.findMany({
          where: { status: { not: "CANCELLED" }, application: { candidateId: b.personId, companyId: b.company.id } },
          select: { application: { select: { divisionId: true, versionId: true } }, plan: { select: { versionId: true } } }, take: 20,
        }),
        db.niceJobsAssignment.findMany({
          where: { profile: { personId: b.personId, companyId: b.company.id }, status: { not: "ENDED" } },
          select: { divisionId: true, versionId: true }, take: 20,
        }),
      ]);
      const divisions = new Set<string>(), versions = new Set<string>();
      for (const row of enrollments) {
        divisions.add(row.application.divisionId);
        versions.add(row.plan.versionId);
        versions.add(row.application.versionId);
      }
      for (const row of assignments) { divisions.add(row.divisionId); versions.add(row.versionId); }
      if (!divisions.size) return [];
      return db.niceJobsTrainingSession.findMany({
        where: {
          divisionId: { in: [...divisions] }, status: "SCHEDULED", endsAt: { gte: now() },
          OR: [{ versionId: null }, { versionId: { in: [...versions] } }],
        },
        select: {
          id: true, title: true, description: true, facilitator: true, startsAt: true, endsAt: true, timezone: true,
          location: true, joinUrl: true, capacity: true,
          division: { select: { name: true } }, version: { select: { title: true, template: { select: { code: true } } } },
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: limit,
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
      if (!(await managedAreas(b, input.divisionId, manage)).length) throw new AccessError("You cannot schedule training in this business area.");
      if (input.versionId) {
        const version = await db.niceJobsVersion.findFirst({
          where: { id: input.versionId, template: { companyId: b.company.id, productId: b.product.id }, areas: { some: { divisionId: input.divisionId } } },
          select: { id: true },
        });
        if (!version) throw new AccessError("This opportunity version is unavailable for the selected business area.");
      }
      const data = {
        divisionId: input.divisionId, versionId: input.versionId ?? null, title: input.title,
        description: input.description ?? null, facilitator: input.facilitator ?? null,
        startsAt, endsAt, timezone: input.timezone, location: input.location ?? null,
        joinUrl: input.joinUrl ?? null, capacity: input.capacity ?? null,
      };
      if (input.id) {
        const changed = await db.niceJobsTrainingSession.updateMany({
          where: { id: input.id, divisionId: { in: await managedAreas(b, undefined, manage) }, revision: input.revision ?? 0, status: "SCHEDULED" },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!changed.count) throw new NiceJobsError("This session changed or is no longer editable. Refresh the list.");
        return { id: input.id };
      }
      return db.niceJobsTrainingSession.create({ data: { ...data, authorId: userId }, select: { id: true } });
    });
  }

  async function cancel(userId: string, raw: unknown) {
    const input = z.object({ id: z.uuid(), revision: z.number().int().min(0) }).strict().parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const changed = await db.niceJobsTrainingSession.updateMany({
        where: { id: input.id, divisionId: { in: await managedAreas(b, undefined, manage) }, revision: input.revision, status: "SCHEDULED" },
        data: { status: "CANCELLED", revision: { increment: 1 } },
      });
      if (!changed.count) throw new NiceJobsError("This session changed or is no longer cancellable. Refresh the list.");
    });
  }

  return { management, detail, upcoming, save, cancel };
}

export const trainingSessions = createTrainingSessions();
