import { randomUUID } from "node:crypto";
import { Disclosure } from "@client/components/ui/disclosure";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { AdvisorLessonEditor, AdvisorPracticeForm, AdvisorReviewForm } from "@client/app/app/nicejobs/advisor-training-form";
import type { LessonResource } from "@server/services/nicejobs/advisor-lesson";
import { advisorTraining } from "@server/services/nicejobs/advisor-training";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import styles from "@client/app/app/nicejobs/advisor-training.module.css";

type Query = Record<string, string | string[] | undefined>;
type Props = { userId: string; base: string; query: Query };

function LessonResources({ items, id, base }: { items: LessonResource[]; id: string; base: string }) {
  return <div className={styles.stack}><h3>Resources</h3>{items.map((r, i) => <div key={i}>
    {r.kind === "text" ? <><strong>{r.title}</strong><p className={styles.prose}>{r.value}</p></> :
      <Anchor href={r.kind === "link" ? r.value : base.replace(/\/gateway$/, "") + "/content/" + encodeURIComponent(r.value) + "?advisorLesson=" + encodeURIComponent(id)}>{r.title}</Anchor>}
  </div>)}</div>;
}

function older(base: string, query: Query, view: string, cursor: string) {
  const params = new URLSearchParams({ view, lessonAfter: cursor });
  for (const key of ["companyId", "divisionId"]) if (typeof query[key] === "string") params.set(key, query[key]);
  return base + "?" + params + "#advisor-lessons";
}

export async function AdvisorTrainingManagement({ userId, base, query }: Props) {
  const page = await advisorTraining.management(userId, typeof query.divisionId === "string" ? query.divisionId : undefined,
    typeof query.lessonAfter === "string" ? query.lessonAfter : undefined);
  return <section id="advisor-lessons" className={styles.section} aria-label="Academic Advisor training">
    <header><h1>Training management</h1><p>Assign lessons and resources to Academic Advisors and review their practice responses.</p></header>
    {!!page.areas.length && <Disclosure title="Create a lesson"><AdvisorLessonEditor base={base} areas={page.areas} initialId={randomUUID()}/></Disclosure>}
    {page.canReview && <section className={styles.stack}><h3>Practice awaiting review</h3>
      {!page.pending.length && <p>No practice responses are waiting for review.</p>}
      {page.pending.map(row => <Disclosure key={row.id} title={row.lesson.title + " · " + (row.advisor.person?.displayName ?? "Advisor")}>
        <div className={styles.stack}><strong>Practice task</strong><p className={styles.prose}>{row.lesson.instructions}</p>
          <strong>Advisor response · Attempt {row.attempt}</strong><p className={styles.prose}>{row.response}</p><AdvisorReviewForm id={row.id}/></div>
      </Disclosure>)}</section>}
    <h3>Assigned lessons</h3>
    {!page.lessons.length && <p>{query.lessonAfter ? "You’ve reached the end of the lesson list." : "Published lessons will appear here."}</p>}
    {page.lessons.map(lesson => <Disclosure key={lesson.id} title={lesson.title + " · " + lesson.division.name}>
      <div className={styles.stack}><LessonResources items={lesson.resources} id={lesson.id} base={base}/>
        <h3>Practice task</h3><p className={styles.prose}>{lesson.instructions}</p></div>
    </Disclosure>)}
    {page.next && <Link href={older(base, query, "training-management", page.next)}>Older lessons</Link>}
  </section>;
}

export async function AdvisorAssignedLessons({ userId, base, query }: Props) {
  const result = await dashboardRead(() => advisorTraining.assigned(userId, typeof query.lessonAfter === "string" ? query.lessonAfter : undefined));
  if (result.status === "UNAVAILABLE") return <Feedback>Your assigned advisor lessons could not be loaded. Refresh to try again.</Feedback>;
  const page = result.data;
  if (!page?.lessons.length) return null;
  return <section id="advisor-lessons" className={styles.section} aria-label="Assigned advisor lessons"><h2>Your advisor lessons</h2>
    {page.lessons.map(lesson => {
      const latest = lesson.attempts[0];
      const status = latest ? ({ COMPLETE: "Complete", SUBMITTED: "Awaiting review", REVISION: "Revision requested" }[latest.status]) : "Ready to start";
      return <Disclosure key={lesson.id} title={lesson.title + " · " + status}>
        <div className={styles.stack}>
          <LessonResources items={lesson.resources} id={lesson.id} base={base}/>
          <h3>Practice task</h3><p className={styles.prose}>{lesson.instructions}</p>
          {lesson.attempts.map(a => <div className={styles.resource} key={a.id}>
            <strong>Your response · Attempt {a.attempt}</strong><p className={styles.prose}>{a.response}</p>
            {a.feedback && <><strong>Admin feedback</strong><p className={styles.prose}>{a.feedback}</p></>}
          </div>)}
          {(!latest || latest.status === "REVISION") && <AdvisorPracticeForm key={latest?.id ?? "first"} lessonId={lesson.id} attempt={(latest?.attempt ?? 0) + 1} lastResponse={latest?.response}/>}
        </div>
      </Disclosure>;
    })}
    {page.next && <Link href={older(base, query, "training-resources", page.next)}>Older lessons</Link>}
  </section>;
}
