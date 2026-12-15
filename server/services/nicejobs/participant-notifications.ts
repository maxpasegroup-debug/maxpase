import { accountAlertPrefix, accountAlertType } from "./account-messages";
import { prisma } from "@server/models/db";

export const orientationInvitationTitle = "Orientation invitation";

type Notice = Record<string, unknown> & { id: string };

const recordViews: Record<string, readonly [string, string]> = {
  TASK: ["mission-details", "task"],
  NICE_JOBS_ASSIGNMENT: ["my-work", "workspaceId"],
  NICE_JOBS_LEAD: ["lead-detail", "leadId"],
  NICE_JOBS_KNOWLEDGE: ["knowledge-detail", "versionId"],
  NICE_JOBS_WALLET: ["worker-wallet", "walletId"],
  NICE_JOBS_EARNING: ["worker-incentive-detail", "earningId"],
  NICE_JOBS_STATEMENT: ["worker-statement", "statementId"],
  NICE_JOBS_PERFORMANCE: ["worker-performance-detail", "snapshotId"],
  NICE_JOBS_PIP: ["worker-pip", "pipId"],
};

function destination(notice: Notice, applicationReferences: Map<string, string>) {
  if (typeof notice.resourceId !== "string" || typeof notice.resourceType !== "string") return;
  if (notice.resourceType === "ORGANIZATION" && notice.type === accountAlertType &&
      typeof notice.reference === "string" && notice.reference.startsWith(accountAlertPrefix)) {
    return "?" + new URLSearchParams({view:"notifications",section:"account-messages",versionId:notice.reference.slice(accountAlertPrefix.length)});
  }
  if (notice.resourceType === "NICE_JOBS_APPLICATION") {
    const reference = applicationReferences.get(notice.resourceId);
    if (!reference) return;
    const training = notice.type === "NICE_JOBS_ONBOARDING";
    const params = new URLSearchParams({ view: training ? "my-onboarding" : "my-applications", reference });
    const section = notice.title === orientationInvitationTitle ? "#application-orientation"
      : notice.title === "Nice Jobs update" ? "#application-recruitment" : "";
    return "?" + params + section;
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
    if (reference) links.set("reminder:" + reminder.id, "?" + new URLSearchParams({ view: "my-onboarding", reference }));
  }
  return links;
}

export async function participantNotificationLinks(userId: string, notices: Notice[], db = prisma): Promise<(Notice & { destination?: string })[]> {
  const ids = notices.flatMap(row => row.resourceType === "NICE_JOBS_APPLICATION" && typeof row.resourceId === "string" ? [row.resourceId] : []);
  // Notifications store an internal row ID. Application and training pages use the public application reference.
  const [applications, reminders] = await Promise.all([ids.length ? db.niceJobsApplication.findMany({
    where: { id: { in: [...new Set(ids)] }, creatorUserId: userId }, select: { id: true, reference: true },
  }) : [], trainingReminderLinks(userId, notices, db)]);
  const references = new Map(applications.map(row => [row.id, row.reference]));
  return notices.map(row => ({ ...row, destination: destination(row, references) ?? reminders.get(String(row.reference)) }));
}
