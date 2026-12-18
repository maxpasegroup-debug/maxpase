import type { Prisma, PrismaClient } from "@prisma/client";
import { canStudyRole } from "@client/lib/job-level-requirement";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { prisma } from "@server/models/db";
import { applicationService } from "./applications";
import { localDay } from "./employee";
import { followUpWhere } from "./level-leads";

import { jobNoticePrefix } from "./participant-notifications";

// An older follow-up can become due long after hundreds of newer leads were added.
// Walk a stable keyset so each refresh checks all events without a large IN clause.
const batchSize = 200;
async function* pages<T extends { id: string }>(read: (after?: string) => Promise<T[]>) {
  let after: string | undefined;
  while (true) {
    const rows = await read(after);
    yield rows;
    if (rows.length < batchSize) return;
    after = rows[rows.length - 1].id;
  }
}

// Derive notices on inbox refresh so no scheduler is required. Stable event
// references keep read state intact across tabs and devices.
export async function syncJobNotices(userId: string, allowed: string[], client: PrismaClient = prisma) {
  const { boundary, studyPlan } = applicationService.internal;
  await client.$transaction(async db => {
    const b = await boundary(db, userId, true);
    const organizationId = b.product.division?.id;
    if (!organizationId || !allowed.includes(organizationId)) return;
    const plan = await studyPlan(db, b);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true, timezone: true } });
    const day = new Date(localDay(new Date(), user.timezone ?? "UTC"));
    const jobs = new Map<string, string>();
    for (const job of plan.records) {
      if (job.disclosure?.journey?.prerequisite && !plan.eligibility.get(job.id)?.eligible) continue;
      if (job.roles?.length) {
        for (const role of job.roles) if (canStudyRole(role)) jobs.set(journeyJobKey(job.code, role.id), role.title);
      } else jobs.set(job.code, job.title);
    }
    const queue: Prisma.NotificationCreateManyInput[] = [];
    const flush = async () => {
      if (!queue.length) return;
      const seen = await db.notification.findMany({ where: { recipientUserId: userId, reference: { in: queue.map(item => item.reference) } }, select: { reference: true } });
      const ids = new Set(seen.map(item => item.reference));
      const fresh = queue.filter(item => !ids.has(item.reference));
      if (fresh.length) await db.notification.createMany({ data: fresh, skipDuplicates: true });
      queue.length = 0;
    };
    const add = (job: string, event: string, title: string, message: string, createdAt?: Date) => {
      queue.push({ recipientUserId: userId, organizationId, resourceType: "ORGANIZATION", resourceId: organizationId,
        type: "NICE_JOBS_LEVEL", title, message, reference: jobNoticePrefix + job + ":" + event, createdAt });
    };
    let completed = false;
    for (const [job, study] of plan.studies) {
      if (!jobs.has(job) || study.blockedBy) { jobs.delete(job); continue; }
      if (completed) add(job, "unlock:1", "New level unlocked", jobs.get(job) + " is ready. Open your job to see the lessons and tools.");
      if (study.learning.complete) completed = true;
    }
    const keys = [...jobs.keys()];
    if (!keys.length) return;
    for await (const lessons of pages(after => db.niceJobsAdvisorLesson.findMany({
      where: { ...(after && { id: { gt: after } }), jobKey: { in: keys }, publication: "PUBLISHED", division: { status: "ACTIVE" },
        publishedAt: { gt: user.createdAt }, divisionId: { in: plan.records.flatMap(record => record.areas.map(area => area.divisionId)) } },
      select: { id: true, jobKey: true, publishedAt: true, title: true, divisionId: true }, orderBy: { id: "asc" }, take: batchSize,
    }))) {
      for (const row of lessons) if (row.jobKey && row.publishedAt && plan.records.some(job => job.code === row.jobKey!.split("/")[0] &&
        job.areas.some(area => area.divisionId === row.divisionId)))
        add(row.jobKey, "lesson:" + row.id + ":" + +row.publishedAt, "New lesson · " + jobs.get(row.jobKey), row.title, row.publishedAt);
      if (queue.length >= batchSize) await flush();
    }
    for await (const reviews of pages(after => db.niceJobsAdvisorPractice.findMany({
      where: { ...(after && { id: { gt: after } }), advisorId: userId, reviewedAt: { not: null }, lesson: { jobKey: { in: keys }, publication: "PUBLISHED" } },
      select: { id: true, status: true, taskNumber: true, reviewedAt: true, lesson: { select: { jobKey: true, title: true } } },
      orderBy: { id: "asc" }, take: batchSize,
    }))) {
      for (const row of reviews) if (row.lesson.jobKey) add(row.lesson.jobKey, "review:" + row.id,
        row.status === "COMPLETE" ? "Practice task approved" : "Revision requested",
        row.lesson.title + (row.taskNumber ? " · Task " + row.taskNumber : "") + " · View feedback", row.reviewedAt!);
      if (queue.length >= batchSize) await flush();
    }
    for await (const leads of pages(after => db.niceJobsLevelLead.findMany({ where: {
      ...(after && { id: { gt: after } }), personId: b.personId, companyId: b.company.id, jobKey: { in: keys },
      OR: [{ ...followUpWhere, followUp: { lte: day } }, { reviewedAt: { not: null } }],
    }, select: { id: true, jobKey: true, followUp: true, admissionStatus: true, reviewedAt: true }, orderBy: { id: "asc" }, take: batchSize }))) {
      for (const row of leads) {
        if (row.followUp && row.followUp <= day) add(row.jobKey, "followup:" + row.id + ":" + +row.followUp,
          "Follow-up due", jobs.get(row.jobKey) + " · Open My Leads to follow up.");
        if (row.reviewedAt) add(row.jobKey, "admission:" + row.id + ":" + +row.reviewedAt,
          row.admissionStatus === "VERIFIED" ? "Admission verified" : "Admission needs correction", jobs.get(row.jobKey) + " · View the decision in My Leads.", row.reviewedAt);
      }
      if (queue.length >= batchSize) await flush();
    }
    await flush();
  }, { timeout: 15000 });
}
