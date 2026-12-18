import { CheckCircle2, Clock3, RotateCcw } from "lucide-react";
import { StudyRefresh } from "@client/app/app/nicejobs/job-lesson-reader";
import styles from "@client/app/app/nicejobs/job-levels.module.css";
import { formatUserTime } from "@client/lib/timezone";
import type { LessonSummary } from "@server/services/nicejobs/lesson-progress";
import type { LevelStep } from "./level-summary";

export function lessonStep(study: LessonSummary, href: string): LevelStep | undefined {
  if (study.expired || !study.started) return;
  const next = study.next;
  if (!next) return;
  return { href: href + "&" + new URLSearchParams({ lesson: next.id, ...(next.after && { lessonAfter: next.after }) }) + "#lesson-" + encodeURIComponent(next.id),
    label: study.needsRevision ? "Review feedback" : study.awaitingReview ? "View submissions" : "Resume lesson",
    description: study.needsRevision ? "Update the practice response your reviewer returned." : study.awaitingReview
      ? "Your practice tasks are waiting for approval."
      : study.completed + " of " + study.total + " lessons complete. Your progress is saved to your account." };
}

export function LessonProgress({ study, timezone }: {
  study: LessonSummary; timezone: string;
}) {
  const { expired, complete, needsStart, days, deadline, pendingOnly, awaitingReview } = study;
  const Icon = expired ? RotateCcw : complete ? CheckCircle2 : Clock3;
  return <div className={styles.study} data-state={expired ? "expired" : complete ? "complete" : undefined}>
    <div className={styles.studyHeading}><Icon size={18} aria-hidden/>
      <strong>{study.completed} of {study.total} lessons complete</strong>
      <span>{study.percent}%</span>
    </div>
    <progress max={study.total} value={study.completed} aria-label="Completed lessons"/>
    {needsStart || expired ? <>
      {expired && <p>Time’s up. Open lesson one to start again. Your earlier submissions and feedback are saved.</p>}
      {days && <p>Your <strong>{days}-day timer</strong> starts when you open {expired ? "lesson one" : "your first lesson"}. Finish the readings and submit all tasks before the deadline. Approval can come later.</p>}
    </> : complete ? <p>All lessons are complete. You can revisit them anytime.</p> : <>
      {deadline && !awaitingReview && <p>Finish by <strong><time dateTime={deadline.toISOString()}>{formatUserTime(deadline, timezone)}</time></strong>. Incomplete progress resets at the deadline.</p>}
      {pendingOnly ? <p role="status">{deadline ? "Submitted on time. Approval can come after the deadline. If a revision is requested after time runs out, you’ll start again." : "All remaining lessons are awaiting approval."}</p>
        : awaitingReview ? <p role="status">Your next lesson unlocks after approval.{deadline && " Once approved, the time you spent waiting is added back to your deadline."}</p>
        : <p>{study.needsRevision && "Check your feedback and resubmit the requested revisions. "}Mark readings complete and submit each practice task for approval.</p>}
    </>}
    <StudyRefresh deadline={!expired && !complete && !awaitingReview ? deadline?.getTime() : undefined} awaitingReview={awaitingReview}/>
  </div>;
}
