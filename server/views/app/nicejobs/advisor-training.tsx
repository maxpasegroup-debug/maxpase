import { BookOpen, CalendarClock, ClipboardCheck, Database, Plus } from "lucide-react";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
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
  const fileBase = base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "");
  return <div className={styles.stack}><h3>Resources</h3>{items.map((r, i) => <div key={i}>
    {r.kind === "text" ? <><strong>{r.title}</strong><p className={styles.prose}>{r.value}</p></> :
      <Anchor href={r.kind === "link" ? r.value : fileBase + "/content/" + encodeURIComponent(r.value) + "?advisorLesson=" + encodeURIComponent(id)}>{r.title}</Anchor>}
  </div>)}</div>;
}

function older(base: string, query: Query, view: string, cursor: string) {
  const params = new URLSearchParams({ view, lessonAfter: cursor });
  for (const key of ["companyId", "divisionId"]) if (typeof query[key] === "string") params.set(key, query[key]);
  return base + "?" + params + "#advisor-lessons";
}

export async function AdvisorTrainingManagement({ userId, base, query }: Props) {
  const page = await advisorTraining.management(userId, typeof query.divisionId === "string" ? query.divisionId : undefined,
    typeof query.lessonAfter === "string" ? query.lessonAfter : undefined, query.trainingTab === "create");
  const current = query.trainingTab === "create" && page.areas.length ? "create" :
    query.trainingTab === "reviews" && page.canReview ? "reviews" :
    query.trainingTab === "content" ? "content" :
    query.trainingTab === "sessions" ? "sessions" : "lessons";
  const href = (tab: string) => {
    const params = new URLSearchParams({ view: "training-management", trainingTab: tab });
    for (const key of ["companyId", "divisionId"]) if (typeof query[key] === "string") params.set(key, query[key]);
    return base + "?" + params;
  };
  const tabs = <AdminTabNav aria-label="Training sections">
    <Link href={href("content")} aria-current={current === "content" ? "page" : undefined}><Database size={17} aria-hidden="true"/>Programme content</Link>
    <Link href={href("sessions")} aria-current={current === "sessions" ? "page" : undefined}><CalendarClock size={17} aria-hidden="true"/>Live sessions</Link>
    <Link href={href("lessons")} aria-current={current === "lessons" || current === "create" ? "page" : undefined}><BookOpen size={17} aria-hidden="true"/>Assigned lessons</Link>
    {page.canReview && <Link href={href("reviews")} aria-current={current === "reviews" ? "page" : undefined}><ClipboardCheck size={17} aria-hidden="true"/>Practice reviews</Link>}
  </AdminTabNav>;
  // Load and resolve the two data-heavy panels only when their tab is open.
  const panel = current === "content" ? await (await import("./training-content")).TrainingContentPanel({ userId, base, query })
    : current === "sessions" ? await (await import("./training-sessions")).TrainingSessionsPanel({ userId, base, query }) : null;
  return <section id="advisor-lessons" className={styles.management} aria-label="Training">
    <header className={styles.header}><div><h1>Training</h1><p>Manage programme content, live sessions and resources by job type.</p></div>
      {page.areas.length > 0 && current === "lessons" && <Link href={href("create")} className={styles.create}><Plus size={17} aria-hidden="true"/>Create lesson</Link>}
    </header>
    {current === "create" ? <section className={styles.panel}>
      <AdminNavLink back href={href("lessons")}>Back to assigned lessons</AdminNavLink><h2>Create a lesson</h2>
      <AdvisorLessonEditor base={base} areas={page.areas} jobs={page.jobs} initialId={randomUUID()}/>
    </section> : <>
      <div className={styles.tabs}>{tabs}</div>
      {current === "content" || current === "sessions" ? panel
        : <section className={styles.panel}>
          {current === "reviews" ? <>
            {!page.pending.length && <div className={styles.empty}><ClipboardCheck aria-hidden="true"/><h2>No practice responses to review</h2><p>Submitted responses appear here for feedback.</p></div>}
            {page.pending.map(row => <Disclosure key={row.id} title={row.lesson.title + " · " + (row.advisor.person?.displayName ?? "Participant")}>
              <div className={styles.stack}><strong>Practice task</strong><p className={styles.prose}>{row.lesson.instructions}</p>
                <strong>Participant response · Attempt {row.attempt}</strong><p className={styles.prose}>{row.response}</p><AdvisorReviewForm id={row.id}/></div>
            </Disclosure>)}
          </> : <>
            {!page.lessons.length && <div className={styles.empty}><BookOpen aria-hidden="true"/><h2>{query.lessonAfter ? "End of assigned lessons" : "No assigned lessons yet"}</h2>
              <p>{query.lessonAfter ? "Return to the latest lessons." : "Published lessons appear here with their resources and practice tasks."}</p></div>}
            {page.lessons.map(lesson => <Disclosure key={lesson.id} title={lesson.title + " · " + (lesson.jobTitle ?? "General training") + " · " + lesson.division.name}>
              <div className={styles.stack}><LessonResources items={lesson.resources} id={lesson.id} base={base}/>
                {lesson.instructions && <><h3>Practice task</h3><p className={styles.prose}>{lesson.instructions}</p></>}</div>
            </Disclosure>)}
            {query.lessonAfter && <AdminNavLink back href={href("lessons")}>Latest lessons</AdminNavLink>}
            {page.next && <AdminNavLink href={older(base, query, "training-management", page.next)}>Older lessons</AdminNavLink>}
          </>}
        </section>}
    </>}
  </section>;
}

export async function AdvisorAssignedLessons({ userId, base, query }: Props) {
  const result = await dashboardRead(() => advisorTraining.assigned(userId, typeof query.lessonAfter === "string" ? query.lessonAfter : undefined));
  if (result.status === "UNAVAILABLE") return <Feedback>Your training resources could not be loaded. Refresh to try again.</Feedback>;
  const page = result.data;
  if (!page?.lessons.length) return null;
  return <section id="advisor-lessons" className={styles.section} aria-label="Training resources"><h2>Training resources</h2>
    {page.lessons.map(lesson => {
      const latest = lesson.attempts[0];
      const status = latest ? ({ COMPLETE: "Complete", SUBMITTED: "Awaiting review", REVISION: "Revision requested" }[latest.status]) : "Ready to start";
      return <Disclosure key={lesson.id} title={<span>{lesson.title}{lesson.instructions && " · " + status}<small className={styles.lessonAudience}>{lesson.jobTitle ? "Job · " + lesson.jobTitle : "General training"}</small></span>}>
        <div className={styles.stack}>
          <LessonResources items={lesson.resources} id={lesson.id} base={base}/>
          {lesson.instructions && <><h3>Practice task</h3><p className={styles.prose}>{lesson.instructions}</p></>}
          {lesson.attempts.map(a => <div className={styles.resource} key={a.id}>
            <strong>Your response · Attempt {a.attempt}</strong><p className={styles.prose}>{a.response}</p>
            {a.feedback && <><strong>Admin feedback</strong><p className={styles.prose}>{a.feedback}</p></>}
          </div>)}
          {lesson.instructions && (!latest || latest.status === "REVISION") && <AdvisorPracticeForm key={latest?.id ?? "first"} lessonId={lesson.id} attempt={(latest?.attempt ?? 0) + 1} lastResponse={latest?.response}/>}
        </div>
      </Disclosure>;
    })}
    {page.next && <Link href={older(base, query, "training-resources", page.next)}>Older lessons</Link>}
  </section>;
}
