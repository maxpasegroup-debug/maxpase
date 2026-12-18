import { CheckCircle2, ChevronRight, Circle, CircleHelp } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { levelRequirementLabel, canApplyToRole } from "@client/lib/job-level-requirement";
import type { readParticipantJourney } from "@server/services/nicejobs/participant-journey-read";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { opportunityHref as link } from "./opportunity-browse";
import type { LevelStep } from "./level-summary";
import sidebar from "@client/app/app/nicejobs/journey-sidebar.module.css";
import styles from "@client/app/app/nicejobs/level-details.module.css";

type Requirement = { title: string; progress: string; met?: boolean; step: LevelStep };
type Plan = { rows: Requirement[]; step: LevelStep; source?: string; note?: string };

export function applicationLevelStep(base: string, application: NonNullable<ParticipantLevel["application"]>): LevelStep {
  return { href: link(base, "my-applications", { reference: application.reference }), label: "Review application",
    description: application.nextStep || "Check your application status and any steps awaiting you." };
}

export function levelUnlockPlan(base: string, level: ParticipantLevel, journey: Awaited<ReturnType<typeof readParticipantJourney>>): Plan {
  const rows: Requirement[] = [];
  const map = link(base, "journey-map");
  const fallback: LevelStep = !level.jobKey && level.application
    ? applicationLevelStep(base, level.application)
    : { href: map, label: "View journey map", description: "Continue with an available level while this one is locked." };
  const previous = level.blockedBy && journey.levels.find(item => item.jobKey === level.blockedBy);
  if (previous) {
    const step = { href: link(base, "level-details", { job: previous.jobKey!, tool: "lessons" }), label: "Open " + previous.name,
      description: "Finish the lessons in " + previous.name + " to continue." };
    rows.push({ title: previous.name + " lessons", met: false, step,
      progress: previous.learning ? previous.learning.completed + " of " + previous.learning.total + " complete" : "Pending" });
  }
  const rule = level.job?.disclosure?.journey?.prerequisite ?? level.application?.disclosure?.journey?.prerequisite;
  const source = rule ? journey.levels.find(chapter => chapter.code === rule.sourceCode) : undefined;
  let note: string | undefined;
  if (rule) {
    const name = source?.name ?? rule.sourceCode;
    const assignment = source?.assignment ?? journey.assignments.find(row => row.templateCode === rule.sourceCode);
    let entry: LevelStep;
    if (source?.jobKey) entry = { href: link(base, "level-details", { job: source.jobKey, tool: "lessons" }), label: "Open prerequisite level", description: "Continue learning in " + name + "." };
    else if (source?.training) entry = { href: link(base, "my-onboarding", { reference: source.training.reference }), label: "Open training", description: "Review your training and readiness for " + name + "." };
    else if (level.jobKey) entry = fallback;
    else if (source?.application) entry = applicationLevelStep(base, source.application);
    else if (source?.job) entry = { href: link(base, "opportunity-details", { versionId: source.job.id }), label: "View prerequisite opportunity", description: "Start with " + name + " to work toward this level." };
    else entry = { href: link(base, "opportunities"), label: "Browse opportunities", description: "Look for the prerequisite opportunity, " + name + "." };
    if (rule.requireReadiness) {
      const step = !source?.jobKey && assignment && (assignment.total > 0 || !source?.training) ? {
        href: source?.assignment ? link(base, "level-details", { level: source.id, assignmentId: assignment.id }) + "#level-small-jobs"
          : link(base, "my-work", { workspaceId: assignment.id, workView: "level" }),
        label: "Open practical jobs", description: "Review the practical jobs assigned to you for " + name + ".",
      } : entry;
      rows.push({ title: "Practical jobs or approved readiness", met: level.access?.ready,
        progress: level.access ? level.access.ready ? "Completed" : "Pending" : "Progress unavailable", step });
    }
    if (rule.verifiedAdmissions > 0) {
      const goal = rule.verifiedAdmissions;
      const remaining = level.access ? Math.max(0, goal - level.access.verified) : undefined;
      const step = assignment ? { href: link(base, "admission-tracker", { opportunity: assignment.id }), label: "Open admission tracker",
        description: remaining ? `You need ${remaining} more verified ${remaining === 1 ? "admission" : "admissions"} for ${name}.` : "Check verified admissions for " + name + "." } : source?.jobKey && source.status !== "Locked" ? {
          href: link(base, "level-details", { job: source.jobKey, tool: "level-leads" }), label: "Open My Leads",
          description: "Follow up with your leads for " + name + ".",
        } : entry;
      rows.push({ title: "Verified eligible admissions", progress: level.access ? level.access.verified + " of " + goal + " verified" : "Progress unavailable",
        met: remaining === undefined ? undefined : remaining === 0, step });
      if (!level.jobKey && !assignment && !source?.jobKey) note = "Admission tracking opens when your assignment starts.";
    }
  }
  const roles = level.job?.roles;
  if (roles?.length && ((!rule && !previous) || !roles.some(canApplyToRole))) {
    const open = roles.filter(role => role.remaining > 0);
    const openStep: LevelStep = { href: map, label: "View journey map", description: "Complete the required levels on your journey, then return here." };
    const fullStep: LevelStep = level.jobKey ? { href: map, label: "View Your Levels", description: "All places for this job are filled. Choose another unlocked level." } : { href: link(base, "opportunities"), label: "Explore other jobs", description: "All places for this opportunity are filled. You can explore other openings." };
    const roleStep = level.application ? fallback : open.length ? openStep : fullStep;
    for (const role of roles) {
      const minimum = role.minimumCompletedLevels ?? 0;
      const progress = role.remaining === 0 ? "All places filled" : minimum && role.completedLevels != null
        ? `${role.completedLevels} of ${minimum} required levels completed` : levelRequirementLabel(minimum);
      const missingCount = role.remaining > 0 && minimum > 0 && role.completedLevels == null;
      rows.push({ title: role.title, progress, met: missingCount ? undefined : canApplyToRole(role), step: roleStep });
    }
    if (!open.length) return { rows, step: roleStep, source: source?.name, note };
  }
  if (!rows.length) note = level.job?.disclosure?.eligibility ?? "Entry requirements will appear with the published opportunity.";
  const first = rows.find(row => row.met === false) ?? rows.find(row => row.met === undefined);
  const step = first && first.met === undefined
    ? { ...first.step, description: "Your progress is unavailable. Check the latest status before continuing." }
    : first?.step ?? fallback;
  return { rows, step, source: source?.name ?? rule?.sourceCode, note };
}

export function UnlockRequirements({ plan, compact = false }: { plan: Plan; compact?: boolean }) {
  return <>
    {!compact && plan.source && <p className={styles.source}>For {plan.source}</p>}
    {plan.rows.length > 0 && <ul className={compact ? sidebar.requirements : styles.checklist}>{plan.rows.map((row, i) => {
      const Icon = row.met === undefined ? CircleHelp : row.met ? CheckCircle2 : Circle;
      return <li key={i}><Link href={row.step.href} aria-label={[row.title, row.progress, row.step.label].join(". ")}>
        {!compact && <Icon size={18} data-complete={row.met} aria-hidden="true"/>}
        <span><strong>{row.title}</strong><small>{row.progress}</small></span><ChevronRight size={16} aria-hidden="true"/>
      </Link></li>;
    })}</ul>}
    {plan.note && <p className={compact ? sidebar.note : styles.source}>{plan.note}</p>}
  </>;
}
