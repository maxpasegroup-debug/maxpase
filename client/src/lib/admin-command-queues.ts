import { niceJobsControlHref, niceJobsControlRecordHref, niceJobsSidebarView } from "./nicejobs-control-navigation";
import { adminApplicationAction, pendingAppealAction } from "@server/services/nicejobs/admin-application-action";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import type { WorkQueue } from "@client/app/app/nicejobs/director-work-queue";

type Overview = Awaited<ReturnType<typeof workforceCommandCenter.overview>>;
type FinanceCounts = NonNullable<Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>["outcomes"]["financeAttention"]>;
export const financeQueueLabels = [
  ["incentives", "Incentive earnings"],
  ["adjustments", "Wallet adjustments"],
  ["settlements", "Settlement reviews"],
  ["payouts", "Payouts awaiting verification"],
  ["exceptions", "Failed wallet reconciliations"],
] as const;

export function adminCommandQueues({ data, base, query, hasView, registrationReviews, finance }: {
  data: Overview; base: string; query: Record<string, string | string[] | undefined>; hasView: (view: string) => boolean;
  registrationReviews?: { pending: number; underReview: number } | null;
  finance?: { counts: FinanceCounts | null; href: (kind: keyof FinanceCounts) => string | null };
}): WorkQueue[] {
  const actionHref = (view: string) => niceJobsControlHref(base, view, query);
  function recordHref(href: string) {
    const view = new URL(href, "https://nicejobs.local").searchParams.get("view");
    return view && hasView(niceJobsSidebarView(view)) ? niceJobsControlRecordHref(base, href, data.companyId) : null;
  }
  const numbers = new Intl.NumberFormat("en-IN");
  const queues: WorkQueue[] = [];
  const appealRefs = new Set(data.appeals.map(item => item.reference));
  const applicationReviews = (data.screening ?? []).filter(item => !appealRefs.has(item.reference)).map(item => {
    // Interview policy and management decisions are available on the full application.
    const action = item.status === "MANAGEMENT_REVIEW" || item.status === "SHORTLISTED"
      ? { owner: null, instruction: (item.status === "SHORTLISTED" ? "Shortlisted" : "Management review") + " · Open the application to see who acts next." }
      : adminApplicationAction({ status: item.status, eligibilityStatus: item.eligibility, screeningStatus: item.screening });
    return { id: "application-" + item.reference, title: item.title, owner: action.owner, detail: action.instruction, href: recordHref(item.href) };
  });
  const registrations = hasView("registration-review") && registrationReviews ? [
    { count: registrationReviews.pending, title: "Registrations awaiting review", status: "PENDING" },
    { count: registrationReviews.underReview, title: "Registrations under review", status: "UNDER_REVIEW" },
  ].filter(item => item.count > 0).map(item => ({ id: "registration-" + item.status, title: item.title,
    owner: "Registration reviewer", detail: numbers.format(item.count) + (item.count === 1 ? " registration" : " registrations"),
    href: actionHref("registration-review") + "&status=" + item.status + "#application-queue" })) : [];
  if ((registrationReviews && hasView("registration-review")) || data.screening !== null || data.managerQueue.offers !== null || data.managerQueue.training !== null || data.appeals.length) {
    queues.push({ key: "reviews", label: "Reviews", items: [
      ...registrations,
      ...data.appeals.map(item => ({ id: "appeal-" + item.reference, title: item.title, owner: pendingAppealAction.owner, detail: pendingAppealAction.instruction + " · " + (item.applicationId ?? item.reference),
        href: hasView("applications") ? actionHref("applications") + "&reference=" + encodeURIComponent(item.reference) : null })),
      ...applicationReviews,
      ...(data.managerQueue.offers ?? []).filter(item => !appealRefs.has(new URL(item.href, "https://nicejobs.local").searchParams.get("reference") ?? "")).map(item => ({
        id: "offer-" + item.id, title: item.title, owner: "Offer issuer", detail: "Issue the approved offer.", href: recordHref(item.href) })),
      ...(data.managerQueue.training ?? []).map(item => ({ id: "training-" + item.id, title: item.title,
        owner: "Assigned training reviewer", detail: item.detail, href: recordHref(item.href) })),
    ] });
  }
  const financeQueues = financeQueueLabels.flatMap(([kind, label]) => {
    const count = finance?.counts?.[kind];
    const href = finance?.href(kind);
    if (count == null || !href) return [];
    return [{ count, id: "finance-" + kind, title: label, owner: "Finance team",
      detail: numbers.format(count) + (count === 1 ? " record" : " records"), href }];
  });
  const attention = new Map<string, Overview["items"][number]>();
  for (const item of [...data.items, ...(data.managerQueue.help ?? []), ...(data.managerQueue.missedTasks ?? [])]) {
    attention.set(item.kind + "-" + item.id, item);
  }
  const canReadFollowups = data.metrics.some(metric => metric.key === "followups" && metric.state !== "NOT_AUTHORIZED");
  if (attention.size || data.managerQueue.missedTasks !== null || data.managerQueue.help !== null || financeQueues.length || canReadFollowups) {
    queues.push({ key: "attention", label: "Needs attention", items: [
      ...Array.from(attention.values(), item => ({
        id: item.kind + item.id, title: item.title, detail: item.detail, due: item.dueAt?.toISOString(), href: recordHref(item.href),
        owner: item.kind === "BLOCKER" ? "Workforce manager" : item.kind === "FOLLOWUP" ? "Assigned lead worker" : "Assigned participant",
      })),
      ...financeQueues.filter(item => item.count > 0),
    ] });
  }
  if (data.upcomingTasks !== null) {
    queues.push({ key: "scheduled", label: "Next 7 days", items: data.upcomingTasks.map(task => ({
      id: task.id, title: task.title, owner: "Assigned participant", detail: "Scheduled task", due: task.dueDate?.toISOString(),
      href: task.niceJobsAssignmentId && hasView("active-workforce")
        ? actionHref("worker-detail") + "&assignmentId=" + encodeURIComponent(task.niceJobsAssignmentId) : null,
    })) });
  }
  return queues;
}
