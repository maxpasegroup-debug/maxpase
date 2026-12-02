import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { createBossService } from "@server/services/group/boss-service";
import { requirePortalAccess } from "@server/services/portals/policy";
import { operationalEvent } from "@server/services/domain/operational-events";
import { createEmployeeService, dayBounds, localDay } from "./employee";
import { followingCalendarMonth, planTimezone } from "./monthly-target-history";
import { NiceJobsError } from "./input";

const id = z.string().trim().min(1).max(200);
const monthInput = z.string().regex(/^(?:19|20|21)\d\d-(?:0[1-9]|1[0-2])$/);
const templateInput = z.object({ title: z.string().trim().min(1).max(200), description: z.string().trim().max(4000).default(""),
  frequency: z.enum(["DAILY", "WEEKLY"]), weekday: z.number().int().min(0).max(6).nullable(), evidenceRequired: z.boolean() });
const snapshot = templateInput.extend({ id, revision: z.number().int().min(0) });
type Template = z.infer<typeof snapshot>;
const templates = z.array(snapshot).min(1).max(6);
const config = z.object({ items: templates, timezone: z.string().default("UTC") });
const parameters = z.object({ assignmentId: id, month: monthInput });
const writeScope = { confirmed: z.literal(true), ...parameters.shape };
const command = z.discriminatedUnion("operation", [
  templateInput.extend({ ...writeScope, operation: z.literal("TEMPLATE"), templateId: id.optional(), revision: z.number().int().nonnegative().optional() }),
  z.object({ ...writeScope, operation: z.literal("GENERATE"), templateIds: z.array(id).min(1).max(6), preview: z.string().length(64) }),
  z.object({ ...writeScope, operation: z.literal("CLOSE"), reason: z.string().trim().min(3).max(800) }),
  z.object({ ...writeScope, operation: z.literal("ROLLOVER") }),
]);
type DB = Prisma.TransactionClient;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function monthSchedule(month: string, startDay: string, items: Template[], end?: Date | null, timezone = "UTC") {
  const days: { date: string; item: Template }[] = [];
  const next = followingCalendarMonth(month);
  for (const cursor = new Date(month + "-01T12:00:00Z"); iso(cursor) < next + "-01"; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = iso(cursor);
    if (date < startDay || (end && dayBounds(date, timezone).end.getTime() - 1 >= end.getTime())) continue;
    for (const item of items) if (item.frequency === "DAILY" || item.weekday === cursor.getUTCDay()) days.push({ date, item });
  }
  return days;
}

export function createMonthlyActivityPlans(client: PrismaClient = prisma, now = () => new Date()) {
  const employee = createEmployeeService(client, now).internal;
  async function manager(db: DB, userId: string, assignmentId: string) {
    const portal = await requirePortalAccess(db, userId, "jobs");
    if (!portal.directorAppointment) await createBossService(client).authority(userId, db);
    const b = await employee.boundary(db, userId);
    const a = await employee.management(db, b, assignmentId, "nicejobs.work.manage");
    const scope = { organizationId: a.divisionId };
    await b.ctx.requireAccess("task.manage", scope);
    await b.ctx.requireAccess("task.read", scope);
    return { a, b, scope, ownership: { companyId: b.company.id, productId: b.product.id, divisionId: a.divisionId } };
  }
  async function transaction<T>(fn: (db: DB) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try { return await client.$transaction(fn, { timeout: 30000 }); }
      catch (e) {
        if (attempt >= 4 || !e || typeof e !== "object" || !("code" in e) || !["P2034", "P2002"].includes(String(e.code))) throw e;
      }
    }
  }
  async function state(db: DB, userId: string, assignmentId: string, month: string, selected: string[]) {
    const access = await manager(db, userId, assignmentId);
    const plan = await db.niceJobsMonthlyActivityPlan.findUnique({ where: { assignmentId_month: { assignmentId, month } } });
    const saved = plan ? config.parse(JSON.parse(plan.configuration)) : null;
    let items: Template[] = saved?.items ?? [];
    if (!saved && selected.length) {
      const ids = [...new Set(selected)].sort();
      const rows = await db.niceJobsMonthlyActivityTemplate.findMany({ where: { ...access.ownership, id: { in: ids } }, orderBy: { id: "asc" } });
      if (ids.length !== rows.length) throw new AccessError("Activity template unavailable");
      items = templates.parse(rows.map(row => ({ ...row, description: row.description ?? "" })));
    }
    const participant = !saved ? await db.person.findUniqueOrThrow({ where: { id: access.a.profile.personId }, select: {
      metadata: true, users: { where: { status: "ACTIVE" }, select: { timezone: true }, orderBy: { id: "asc" }, take: 1 },
    } }) : null;
    const timezone = saved?.timezone ?? planTimezone(participant?.metadata, participant?.users[0]?.timezone ?? "UTC");
    const day = localDay(now(), timezone), firstDay = month + "-01";
    const startDay = plan?.startDay ?? [firstDay, day, access.a.startDate ? localDay(access.a.startDate, timezone) : firstDay].sort().at(-1)!;
    const schedule = monthSchedule(month, startDay, items, access.a.endDate, timezone);
    const preview = hash({ assignmentId, month, startDay, end: access.a.endDate, items, timezone });
    return { ...access, plan, items, schedule, preview, startDay, day, timezone };
  }
  async function overview(userId: string, assignmentId: string, month: string, selected: string[] = []) {
    parameters.parse({ assignmentId, month }); z.array(id).max(6).parse(selected);
    return transaction(async db => {
      const s = await state(db, userId, assignmentId, month, selected);
      const choices = await db.niceJobsMonthlyActivityTemplate.findMany({ where: s.ownership, orderBy: [{ title: "asc" }, { id: "asc" }] });
      const history = await db.niceJobsMonthlyActivityPlan.findMany({ where: { assignmentId }, select: { month: true, status: true },
        orderBy: { month: "desc" }, take: 24 });
      const activities = s.plan ? await db.niceJobsMonthlyActivityTask.findMany({ where: { planId: s.plan.id }, select: { date: true, templateId: true, task: { select: { id: true, title: true, status: true } } } }) : [];
      const bySlot = new Map(activities.map(row => [row.date + "/" + row.templateId, row.task]));
      const scheduled = new Set(s.schedule.map(row => row.date + "/" + row.item.id));
      const schedule = [
        ...s.schedule.map(({ date, item }) => ({ date, title: item.title, task: bySlot.get(date + "/" + item.id) ?? null, expired: date < s.day })),
        ...activities.filter(row => !scheduled.has(row.date + "/" + row.templateId)).map(row => ({ date: row.date, title: row.task.title, task: row.task, expired: row.date < s.day })),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
      const canReview = (await s.b.ctx.decide("nicejobs.report.read", s.scope)).allowed;
      const reports = canReview ? await db.niceJobsDailyReport.groupBy({ by: ["reportDate"], where: { assignmentId, reportDate: { gte: month + "-01", lt: followingCalendarMonth(month) + "-01" } } }) : null;
      return { assignment: { id: assignmentId, name: s.a.profile.person.displayName, title: s.a.version.title, divisionId: s.a.divisionId, companyId: s.b.company.id }, month, timezone: s.timezone, choices, history,
        status: s.plan?.status ?? null, closedAt: s.plan?.closedAt, note: s.plan?.closingNote, items: s.items, preview: s.preview,
        canClose: Boolean(s.plan && s.plan.status === "OPEN" && canReview && month < s.day.slice(0, 7)), canRollover: s.plan?.status === "CLOSED" && canReview,
        reportDays: reports?.length ?? null,
        schedule };
    });
  }
  async function log(db: DB, userId: string, divisionId: string, entityId: string, operation: string, metadata?: Prisma.InputJsonValue) {
    await operationalEvent(db, { actorUserId: userId, organizationId: divisionId, entityId, entityType: operation === "template_saved" ? "NiceJobsMonthlyActivityTemplate" : "NiceJobsMonthlyActivityPlan",
      action: "nicejobs.monthly_activity." + operation, result: "SUCCESS", metadata });
  }
  async function mutate(userId: string, raw: unknown) {
    const c = command.parse(raw);
    if (c.operation === "TEMPLATE") return transaction(async db => {
      const { ownership, a, b } = await manager(db, userId, c.assignmentId);
      await employee.active(db, b, a);
      if ((c.frequency === "WEEKLY") !== (c.weekday !== null)) throw new NiceJobsError("Select a weekday only for weekly activities.");
      const data = templateInput.parse(c);
      let templateId = c.templateId;
      if (templateId) {
        if (c.revision === undefined || !(await db.niceJobsMonthlyActivityTemplate.updateMany({ where: { id: templateId, ...ownership, revision: c.revision }, data: { ...data, revision: { increment: 1 } } })).count)
          throw new NiceJobsError("The template changed. Refresh before saving.");
      } else templateId = (await db.niceJobsMonthlyActivityTemplate.create({ data: { ...ownership, ...data } })).id;
      await log(db, userId, a.divisionId, templateId, "template_saved");
      return { id: templateId };
    });
    if (c.operation === "GENERATE") {
      const initial = await transaction(async db => {
        const s = await state(db, userId, c.assignmentId, c.month, c.templateIds);
        await employee.active(db, s.b, s.a);
        if (s.plan?.status === "CLOSED" || c.month < s.day.slice(0,7)) throw new NiceJobsError("Choose an open current or future month.");
        if (s.preview !== c.preview || !s.schedule.length) throw new NiceJobsError("Review the current schedule before generating tasks.");
        let planId = s.plan?.id;
        if (!planId) {
          planId = (await db.niceJobsMonthlyActivityPlan.create({ data: { assignmentId: c.assignmentId, month: c.month, configuration: JSON.stringify({ items: s.items, timezone: s.timezone }), startDay: s.startDay } })).id;
          await log(db, userId, s.a.divisionId, planId, "opened", { month: c.month });
        }
        const linked = await db.niceJobsMonthlyActivityTask.findMany({ where: { planId }, select: { date: true, templateId: true } });
        const keys = new Set(linked.map(r => r.date + "/" + r.templateId));
        return { planId, timezone: s.timezone, schedule: s.schedule.filter(r => r.date >= s.day && !keys.has(r.date + "/" + r.item.id)) };
      });
      for (const { date, item } of initial.schedule) await transaction(async db => {
        const { a, b } = await manager(db, userId, c.assignmentId);
        await employee.active(db, b, a);
        const slot = { planId: initial.planId, templateId: item.id, date };
        if (await db.niceJobsMonthlyActivityTask.findUnique({ where: { planId_templateId_date: slot } })) return;
        const dueDate = new Date(dayBounds(date, initial.timezone).end.getTime() - 1);
        if (date < localDay(now(), initial.timezone) || (a.endDate && dueDate >= a.endDate)) return;
        if (!(await db.niceJobsMonthlyActivityPlan.updateMany({ where: { id: initial.planId, status: "OPEN" }, data: { revision: { increment: 1 } } })).count)
          throw new NiceJobsError("The monthly plan is closed.");
        const task = await employee.mutateInTransaction(db, userId, { operation: "ASSIGN_TASK", confirmed: true, idempotencyKey: randomUUID(), assignmentId: a.id,
          title: item.title, description: item.description || undefined, evidenceRequired: item.evidenceRequired, dueDate, reason: "Monthly activity plan " + c.month });
        await db.niceJobsMonthlyActivityTask.create({ data: { ...slot, taskId: task.id } });
      });
      return { id: initial.planId };
    }
    return transaction(async db => {
      const s = await state(db, userId, c.assignmentId, c.month, []);
      if (!s.plan) throw new NiceJobsError("Monthly plan unavailable.");
      await s.b.ctx.requireAccess("nicejobs.report.read", s.scope);
      if (c.operation === "CLOSE") {
        if (s.plan.status === "CLOSED") return { id: s.plan.id };
        if (c.month >= s.day.slice(0, 7)) throw new NiceJobsError("The calendar month must end before closing.");
        await db.niceJobsMonthlyActivityPlan.update({ where: { id: s.plan.id, revision: s.plan.revision }, data: { status: "CLOSED", closingNote: c.reason, closedAt: now(), revision: { increment: 1 } } });
        const reports = await db.niceJobsDailyReport.groupBy({ by: ["reportDate"], where: { assignmentId: c.assignmentId, reportDate: { gte: c.month + "-01", lt: followingCalendarMonth(c.month) + "-01" } } });
        await log(db, userId, s.a.divisionId, s.plan.id, "closed", { reportDays: reports.length, month: c.month, reason: c.reason });
        return { id: s.plan.id };
      }
      if (s.plan.status !== "CLOSED") throw new NiceJobsError("Close the previous calendar month first.");
      await employee.active(db, s.b, s.a);
      const month = followingCalendarMonth(c.month);
      const existing = await db.niceJobsMonthlyActivityPlan.findUnique({ where: { assignmentId_month: { assignmentId: c.assignmentId, month } } });
      if (existing) {
        if (existing.configuration !== s.plan.configuration) throw new NiceJobsError("Next month already has a different activity plan.");
        return { id: existing.id };
      }
      const next = await db.niceJobsMonthlyActivityPlan.create({ data: { assignmentId: c.assignmentId, month, configuration: s.plan.configuration, startDay: [month + "-01", s.day].sort().at(-1)! } });
      await log(db, userId, s.a.divisionId, next.id, "rollover", { previous: s.plan.id, month });
      return { id: next.id };
    });
  }
  return { overview, mutate };
}
export const monthlyActivityPlans = createMonthlyActivityPlans();
