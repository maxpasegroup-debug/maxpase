import { accountAlertPrefix, accountAlertType } from "./account-messages";
import { prisma } from "@server/models/db";
import { z } from "zod";

export const jobNoticePrefix = "job-update:";
export function jobNoticeHref(reference: string, reviewedLesson?: string) {
  if (!reference.startsWith(jobNoticePrefix)) return;
  const [job, kind, id] = reference.slice(jobNoticePrefix.length).split(":");
  if (!job || !["lesson", "review", "unlock", "followup", "admission"].includes(kind)) return;
  const leads = kind === "followup" || kind === "admission";
  const lesson = kind === "lesson" ? id : kind === "review" ? reviewedLesson : undefined;
  const targetLesson = z.uuid().safeParse(lesson).success ? lesson : undefined;
  const targetLead = leads && z.uuid().safeParse(id).success ? id : undefined;
  const fields = new URLSearchParams({ view: "level-details", job, ...(kind !== "unlock" && { tool: leads ? "level-leads" : "lessons" }),
    ...(targetLead ? { leadId: targetLead } : kind === "followup" && { filter: "follow-up" }), ...(targetLesson && { lesson: targetLesson }) });
  return "?" + fields + (targetLesson ? "#lesson-" + targetLesson : "");
}

export const orientationInvitationTitle = "Orientation invitation";

type Notice = Record<string, unknown> & { id: string };

const recordViews: Record<string, readonly [string, string]> = {
  TASK: ["level-details", "task"],
  NICE_JOBS_ASSIGNMENT: ["my-work", "workspaceId"],
  NICE_JOBS_LEAD: ["lead-detail", "leadId"],
  NICE_JOBS_KNOWLEDGE: ["knowledge-detail", "versionId"],
  NICE_JOBS_WALLET: ["worker-wallet", "walletId"],
  NICE_JOBS_EARNING: ["worker-incentive-detail", "earningId"],
  NICE_JOBS_STATEMENT: ["worker-statement", "statementId"],
  NICE_JOBS_PERFORMANCE: ["worker-performance-detail", "snapshotId"],
  NICE_JOBS_PIP: ["worker-pip", "pipId"],
};

function destination(notice: Notice, applicationReferences: Map<string, string>, reviewLessons: Map<string, string>) {
  if (typeof notice.resourceId !== "string" || typeof notice.resourceType !== "string") return;
  if (notice.type === "NICE_JOBS_LEVEL" && typeof notice.reference === "string")
    return jobNoticeHref(notice.reference, reviewLessons.get(notice.reference.split(":")[3]));
  if (notice.resourceType === "ORGANIZATION" && notice.type === accountAlertType &&
      typeof notice.reference === "string" && notice.reference.startsWith(accountAlertPrefix)) {
    return "?" + new URLSearchParams({view:"notifications",section:"account-messages",versionId:notice.reference.slice(accountAlertPrefix.length)});
  }
  if (notice.resourceType === "NICE_JOBS_APPLICATION") {
    const reference = applicationReferences.get(notice.resourceId);
    if (!reference) return;
    return "?" + new URLSearchParams({ view: "level-details", reference });
  }
  const record = recordViews[notice.resourceType];
  if (record) return "?" + new URLSearchParams({ view: record[0], [record[1]]: notice.resourceId });
}

async function trainingReminderLinks(userId: string, notices: Notice[], db: typeof prisma) {
  const reminderIds = notices.flatMap(row =>
    row.type === "REMINDER" && row.resourceType === "ORGANIZATION" && typeof row.reference === "string" && row.reference.startsWith("reminder:")
      ? [row.reference.slice("reminder:".length)] : []);
  const links = new Map<string, string>();
  if (!reminderIds.length) return links;
  const reminders = await db.reminder.findMany({
    where: { id: { in: reminderIds }, recipientUserId: userId, reference: { startsWith: "nicejobs-training:" } },
    select: { id: true, reference: true },
  });
  if (!reminders.length) return links;
  const enrollmentIds = reminders.map(row => row.reference.split(":")[1]);
  const enrollments = await db.niceJobsOnboarding.findMany({
    where: { id: { in: enrollmentIds }, application: { creatorUserId: userId } },
    select: { id: true, application: { select: { reference: true } } },
  });
  const references = new Map(enrollments.map(row => [row.id, row.application.reference]));
  for (const reminder of reminders) {
    const reference = references.get(reminder.reference.split(":")[1]);
    if (reference) links.set("reminder:" + reminder.id, "?" + new URLSearchParams({ view: "level-details", reference }));
  }
  return links;
}

export async function participantNotificationLinks(userId: string, notices: Notice[], db = prisma): Promise<(Notice & { destination?: string })[]> {
  const visible = notices.filter(row => row.resourceType !== "NICE_JOBS_APPLICATION" || row.type === "NICE_JOBS_ONBOARDING");
  const ids = visible.flatMap(row => row.resourceType === "NICE_JOBS_APPLICATION" && typeof row.resourceId === "string" ? [row.resourceId] : []);
  // Training links use the public enrollment reference.
  const reviewIds = visible.flatMap(row => {
    if (row.type !== "NICE_JOBS_LEVEL" || typeof row.reference !== "string") return [];
    const [, , kind, id] = row.reference.split(":");
    return kind === "review" && z.uuid().safeParse(id).success ? [id] : [];
  });
  const [applications, reminders, reviews] = await Promise.all([ids.length ? db.niceJobsApplication.findMany({
    where: { id: { in: [...new Set(ids)] }, creatorUserId: userId }, select: { id: true, reference: true },
  }) : [], trainingReminderLinks(userId, visible, db), reviewIds.length ? db.niceJobsAdvisorPractice.findMany({
    where: { id: { in: reviewIds }, advisorId: userId }, select: { id: true, lessonId: true },
  }) : []]);
  const references = new Map(applications.map(row => [row.id, row.reference]));
  const reviewLessons = new Map(reviews.map(row => [row.id, row.lessonId]));
  return visible.map(row => ({ ...row, destination: destination(row, references, reviewLessons) ?? reminders.get(String(row.reference)) }));
}
