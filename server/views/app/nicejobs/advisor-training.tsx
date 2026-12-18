import workflow from "@client/app/app/nicejobs/level-workflow.module.css";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { HiddenField } from "@client/components/ui/hidden-field";
import { JobLesson, LessonButton, LockedLesson, TimedLessonList } from "@client/app/app/nicejobs/job-lesson-reader";
import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { PracticeReviewFiles } from "@client/app/app/nicejobs/practice-review-files";
import { BookOpen, ChevronDown, ClipboardCheck, Database, Plus } from "lucide-react";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { randomUUID } from "node:crypto";
import { Disclosure } from "@client/components/ui/disclosure";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { AdvisorLessonEditor, AdvisorPracticeForm, AdvisorReviewForm, LessonActions } from "@client/app/app/nicejobs/advisor-training-form";
import { formatLabels, orderedFormats, type LessonResource, type PracticeTask } from "@server/services/nicejobs/advisor-lesson";
import lessonStyles from "@client/app/app/nicejobs/job-levels.module.css";
import { lessonPageSize } from "@server/services/nicejobs/lesson-progress";
import { participantPractice } from "@server/services/nicejobs/advisor-practice";
import { advisorTraining, type AdminJobScope, type LessonSelection } from "@server/services/nicejobs/advisor-training";
import { PostingMaterials } from "./posting-materials";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import styles from "@client/app/app/nicejobs/advisor-training.module.css";

type Query = Record<string, string | string[] | undefined>;
type Props = { userId: string; base: string; query: Query };

function LessonPractice({ tasks }: { tasks: PracticeTask[] }) {
  if (!tasks.length) return null;
  if (tasks.length === 1) return <><h3>Practice task · {formatLabels(tasks[0].submissionTypes)}</h3><p className={styles.prose}>{tasks[0].prompt}</p></>;
  return <div className={styles.stack}><h3>Practice tasks</h3>
    <ol className={styles.tasks}>{tasks.map(task => <li className={styles.prose} key={task.id}>{task.prompt} <small>({formatLabels(task.submissionTypes)})</small></li>)}</ol>
  </div>;
}

type ParticipantTask = ReturnType<typeof participantPractice>[number];

function taskStatus(task: ParticipantTask) {
  switch (task.latest?.status) {
    case "COMPLETE": return "Complete";
    case "REVISION": return "Revision requested";
    case "SUBMITTED": return "Awaiting review";
    default: return "Ready to start";
  }
}

function progressLabel(tasks: ParticipantTask[]) {
  if (!tasks.length) return "";
  if (tasks.length === 1) return taskStatus(tasks[0]);
  const completed = tasks.filter(task => task.latest?.status === "COMPLETE").length;
  const revisions = tasks.some(task => task.latest?.status === "REVISION");
  return completed + " of " + tasks.length + " tasks complete" + (revisions ? " · Revision requested" : "");
}

function contentBase(base: string) {
  return base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "");
}

function PracticeResponse({ base, answer, reviewing = false }: {
  base: string; answer: ParticipantTask["responses"][number]; reviewing?: boolean;
}) {
  const files = (answer.files ?? []).map(({ filename, mime, fileId }) => ({
    filename, mime, href: contentBase(base) + "/content/" + encodeURIComponent(fileId) + "?practiceAttempt=" + encodeURIComponent(answer.id),
  }));
  return <>
    {answer.response && <p className={styles.prose}>{answer.response}</p>}
    {files.length > 0 && (reviewing ? <PracticeReviewFiles files={files}/> : files.map(({ href, filename, mime }, index) =>
      <div key={href} className={styles.responseFile}>
        {files.length > 1 && <small className={styles.hint}>File {index + 1} of {files.length}</small>}
        <ResourceMedia title={filename} type={mime} src={href + "&preview=true"}/>
        <Anchor href={href}>Download {filename}</Anchor>
      </div>))}
  </>;
}

function PracticeCard({ lessonId, task, base }: { lessonId: string; task: ParticipantTask; base: string }) {
  const { latest, original, current, number } = task;
  const label = number === null ? "Earlier lesson response" : (current === null ? "Earlier task " : "Task ") + number;
  const changed = current !== original || formatLabels(task.currentTypes) !== formatLabels(task.allowedTypes);
  const form = { lessonId, taskId: task.id, taskLabel: label, practiceRevision: task.revision, attempt: task.nextAttempt };
  return <section className={styles.taskCard} aria-label={label}>
    <div className={styles.taskHeading}>
      <h4>{label}{latest?.submittedTypes ? " · " + formatLabels(orderedFormats(latest.submittedTypes)) :
        task.allowedTypes.length === 1 ? " · " + formatLabels(task.allowedTypes) : ""}</h4><span data-state={latest?.status ?? "READY"}>{taskStatus(task)}</span>
    </div>
    {changed && <p className={styles.hint}>Your submission and any revisions keep the original task and allowed formats.</p>}
    <p className={styles.prose}>{original}</p>
    {task.responses.map(response => <div className={styles.resource} key={response.id}>
      <strong>Your response · Attempt {response.attempt}</strong><PracticeResponse base={base} answer={response}/>
      {response.feedback && <><strong>Admin feedback</strong><p className={styles.prose}>{response.feedback}</p></>}
    </div>)}
    {((!latest && current !== null) || latest?.status === "REVISION") && <AdvisorPracticeForm key={task.revision + form.attempt} base={base} {...form}
      allowedTypes={task.allowedTypes} lastResponse={latest?.response}/>}
    {task.previousResponses.length > 0 && <Disclosure title="Previous level attempts">
      {task.previousResponses.map(response => <div className={styles.resource} key={response.id}>
        <strong>Earlier response · Attempt {response.attempt}</strong>
        <p className={styles.prose}>{response.instructionsSnapshot}</p>
        <PracticeResponse base={base} answer={response}/>
        {response.feedback && <><strong>Admin feedback</strong><p className={styles.prose}>{response.feedback}</p></>}
      </div>)}
    </Disclosure>}
    {changed && current && <Disclosure title="View updated task">
      <strong>{formatLabels(task.currentTypes)}</strong><p className={styles.prose}>{current}</p>
    </Disclosure>}
  </section>;
}

function LessonResources({ items, id, base }: { items: (LessonResource & { mediaType?: string })[]; id: string; base: string }) {
  const fileBase = contentBase(base);
  if (!items.length) return null;
  return <div className={styles.stack}><h3>Resources</h3>{items.map((r, i) => {
    if (r.kind === "text") return <div key={i}><strong>{r.title}</strong><p className={styles.prose}>{r.value}</p></div>;
    const href = r.kind === "link" ? r.value : fileBase + "/content/" + encodeURIComponent(r.value) + "?advisorLesson=" + encodeURIComponent(id);
    return <div key={i}><Anchor href={href}>{r.title}</Anchor>
      <ResourceMedia title={r.title} type={r.mediaType} src={r.kind === "file" ? href + "&preview=true" : href}/>
    </div>;
  })}</div>;
}

function older(base: string, query: Query, view: string, cursor: string) {
  const params = new URLSearchParams({ view, lessonAfter: cursor });
  for (const key of ["companyId", "divisionId"]) if (typeof query[key] === "string") params.set(key, query[key]);
  return base + "?" + params + "#advisor-lessons";
}

type JobTraining = {
  scope: AdminJobScope; title: string; published: boolean; href: (tab: "lessons" | "reviews") => string;
};
export async function AdvisorTrainingManagement({ userId, base, query, job, adminViews }: Props & {
  job?: JobTraining; adminViews?: string[];
}) {
  const general = !job && adminViews?.includes("templates");
  const jobKey = job?.scope.jobKey;
  const backLabel = job ? "Back to lessons" : general ? "General lessons" : "Assigned lessons";
  const str = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const reviewSearch = str("reviewSearch")?.trim().slice(0, 120) ?? "";
  const reviewAfter = str("reviewAfter");
  const history = str("reviewHistory")?.slice(0, 100);
  const reviewStatus = ["COMPLETE", "REVISION", "ALL"].includes(str("reviewStatus") ?? "") ? str("reviewStatus")! : "SUBMITTED";
  const page = await advisorTraining.management(userId, typeof query.divisionId === "string" ? query.divisionId : undefined,
    typeof query.lessonAfter === "string" ? query.lessonAfter : undefined, query.trainingTab === "create" || typeof query.editLesson === "string",
    query.trainingTab === "reviews" ? { search: reviewSearch, after: reviewAfter, status: reviewStatus, ...(history && { history }) } : undefined, job?.scope ?? (general ? "general" : undefined));
  const canCreate = page.areas.length > 0 && (!job || job.published);
  const current = query.trainingTab === "create" && canCreate ? "create" :
    query.trainingTab === "reviews" && page.canReview ? "reviews" :
    query.trainingTab === "content" || (general && !query.trainingTab && !query.editLesson) ? "content" : "lessons";
  const href = (tab: string) => {
    if (job) return tab === "reviews" ? job.href("reviews") : job.href("lessons") + (tab === "create" ? "&trainingTab=create" : "");
    const params = new URLSearchParams({ view: "training-management", trainingTab: tab });
    for (const key of ["companyId", "divisionId"]) if (typeof query[key] === "string") params.set(key, query[key]);
    return base + "?" + params;
  };
  const reviewsHref = (status: string, after?: string) => href("reviews") + "&" + new URLSearchParams({
    reviewStatus: status, ...(reviewSearch && { reviewSearch }), ...(history && { reviewHistory: history }), ...(after && { reviewAfter: after }),
  });
  const reviewCount = (status: string) => page.reviewCounts?.reduce((sum, row) => sum + (status === "ALL" || status === row.status ? row._count : 0), 0);
  const lessonsHref = href("lessons") + (typeof query.lessonAfter === "string" ? "&lessonAfter=" + encodeURIComponent(query.lessonAfter) : "");
  if (current === "lessons" && typeof query.editLesson === "string") {
    const lesson = page.lessons.find(item => item.id === query.editLesson);
    const area = page.areas.find(item => item.id === lesson?.divisionId);
    return <section className={styles.management} aria-labelledby="lesson-editor-title">
      <header className={styles.editorHeader}>
        <div><h1 id="lesson-editor-title">Edit lesson content</h1>
          {lesson && area && <p>{lesson.title} · {lesson.jobTitle ?? "General training"} · {area.name}</p>}</div>
        <AdminNavLink back href={lessonsHref}>{backLabel}</AdminNavLink>
      </header>
      {lesson && area ? <AdvisorLessonEditor key={lesson.id} base={base} initialId={lesson.id} areas={[area]} jobs={page.jobs ?? []} initialJobKey={lesson.jobKey ?? undefined} levels={[]}
        editing={{ title: lesson.title, materialIds: lesson.materialIds, revision: lesson.revision, tasks: lesson.practiceTasks, resources: lesson.resources }}/>
        : <Feedback>This lesson is unavailable for editing. Return to the lesson list and select it again.</Feedback>}
    </section>;
  }
  const tabs = <AdminTabNav aria-label="Training sections">
    <Link href={href("content")} aria-current={current === "content" ? "page" : undefined}><Database size={17} aria-hidden="true"/>Programme content</Link>
    <Link href={href("lessons")} aria-current={current === "lessons" || current === "create" ? "page" : undefined}><BookOpen size={17} aria-hidden="true"/>{general ? "General lessons" : "Assigned lessons"}</Link>
    {page.canReview && <Link href={href("reviews")} aria-current={current === "reviews" ? "page" : undefined}><ClipboardCheck size={17} aria-hidden="true"/>{general ? "General reviews" : "Practice reviews"}</Link>}
  </AdminTabNav>;
  const panel = current === "content" ? await (await import("./training-content")).TrainingContentPanel({ userId, base, query }) : null;
  if (current === "create") return <section id="advisor-lessons" className={styles.management} aria-labelledby="lesson-editor-title">
    <header className={styles.editorHeader}>
      <div><h1 id="lesson-editor-title">Create a lesson</h1><p>{job ? "For " + job.title : "Prepare training materials and choose who receives them."}</p></div>
      <AdminNavLink back href={href("lessons")}>{backLabel}</AdminNavLink>
    </header>
    <AdvisorLessonEditor base={base} areas={page.areas} jobs={page.jobs ?? []} levels={page.levels ?? []} jobLesson={!!job} initialJobKey={jobKey ?? (general ? "general" : str("jobKey"))} initialId={randomUUID()}/>
  </section>;
  return <section id="advisor-lessons" className={styles.management} aria-label="Training">
    <header className={styles.header}><div>{job ? <><h2>{current === "reviews" ? "Practice reviews" : "Lessons"}</h2>
        <p>{current === "reviews" ? "Review individual tasks and send feedback." : "Participants complete lessons in order. Open a lesson to manage its tasks and resources."}</p></>
        : <><h1>Training</h1>{general ? <p>Manage shared training here. Open <Link href={base + "?view=templates"}>Job postings</Link> for a job’s lessons, live sessions and practice reviews.</p>
          : <p>Manage programme content and resources by job type.</p>}</>}</div>
      {canCreate && current === "lessons" && <Link href={href("create")} className={styles.create}><Plus size={17} aria-hidden="true"/>Create lesson</Link>}
    </header>
      {!job && <div className={styles.tabs}>{tabs}</div>}
      {current === "content" ? panel
        : <section className={styles.panel}>
          {current === "reviews" ? <>
            <div className={workflow.stack}>
              {history && <div className={workflow.split}><h3>Task submission history</h3>
                <Link href={href("reviews")}>Back to review queue</Link></div>}
              <nav aria-label="Review status" className={workflow.tabs}>
                {[["SUBMITTED", "Pending"], ["COMPLETE", "Approved"], ["REVISION", "Revisions"], ["ALL", "All submissions"]].map(([status, label]) =>
                  <Link key={status} href={reviewsHref(status)} aria-current={status === reviewStatus ? "page" : undefined}>{label}
                    {page.reviewCounts && <span>{reviewCount(status)}</span>}</Link>)}
              </nav>
              <Form action={base} method="get" className={workflow.actions}>
                {Array.from(new URLSearchParams(href("reviews").split("?")[1]), ([name, value]) =>
                  <HiddenField key={name} name={name} value={value}/>)}
                <HiddenField name="reviewStatus" value={reviewStatus}/>
                {history && <HiddenField name="reviewHistory" value={history}/>}
                <TextField key={reviewSearch} type="search" label="Search submissions" placeholder="Participant, job, lesson or response"
                  name="reviewSearch" defaultValue={reviewSearch} maxLength={120}/>
                <Button type="submit" color="primary">Search</Button>
                {reviewSearch && <Link href={href("reviews") + "&" + new URLSearchParams({ reviewStatus, ...(history && { reviewHistory: history }) })}>Clear</Link>}
              </Form>
              {!page.pending.length && <div className={styles.empty}><ClipboardCheck aria-hidden="true"/>
                <h2>{reviewSearch || reviewStatus !== "SUBMITTED" ? "No matching submissions" : "No practice responses to review"}</h2>
                <p>{reviewSearch ? "Try another participant or lesson." : "Submitted responses appear here for feedback."}</p></div>}
              {page.pending.map(row => <Disclosure defaultOpen={!!history} key={row.id} title={row.lesson.title + " · " +
                (row.taskNumber ? "Task " + row.taskNumber : "Earlier lesson response") + " · " + (row.advisor.person?.displayName ?? "Participant") +
                " · " + (row.status === "COMPLETE" ? "Approved" : row.status === "REVISION" ? "Revision requested" : "Pending")}>
                <div className={styles.stack}><small>{row.lesson.jobTitle} · {row.createdAt?.toLocaleString("en-IN")}</small>
                  <strong>{row.taskNumber ? "Task " + row.taskNumber : "Original practice"}</strong>
                  <p className={styles.prose}>{row.instructionsSnapshot}</p>
                  <strong>Participant response · Attempt {row.attempt}</strong><PracticeResponse base={base} answer={row} reviewing/>
                  {!history && <Link href={href("reviews") + "&" + new URLSearchParams({ reviewStatus: "ALL", reviewHistory: row.id })}>View task submission history</Link>}
                  {row.reviewedAt ? <div className={workflow.row}><strong>Feedback · {row.reviewedAt.toLocaleString("en-IN")}</strong>
                    {row.reviewer?.person && <small>Reviewed by {row.reviewer.person.displayName}</small>}<p>{row.feedback}</p></div>
                    : <AdvisorReviewForm id={row.id} jobKey={jobKey}/>}
                </div>
              </Disclosure>)}
              <div className={workflow.actions}>
                {reviewAfter && <AdminNavLink back href={reviewsHref(reviewStatus)}>First page</AdminNavLink>}
                {page.reviewNext && <AdminNavLink href={reviewsHref(reviewStatus, page.reviewNext)}>Next 20 responses</AdminNavLink>}
              </div>
            </div>
          </> : <>
            {!!page.lessons.length && <p className={styles.hint}>Only published lessons count towards progress. Archiving preserves responses.</p>}
            {!page.lessons.length && <div className={styles.empty}><BookOpen aria-hidden="true"/><h2>{query.lessonAfter ? "End of assigned lessons" : job ? "No lessons for this job yet" : "No assigned lessons yet"}</h2>
              <p>{query.lessonAfter ? "Return to the latest lessons." : "Published lessons appear here with their resources and practice tasks."}</p></div>}
            {page.lessons.map((lesson, index) => {
              const sibling = (row: typeof lesson) => row.divisionId === lesson.divisionId &&
                row.jobKey === lesson.jobKey && row.publication !== "ARCHIVED";
              const canMoveUp = !!query.lessonAfter || page.lessons.slice(0, index).some(sibling);
              const canMoveDown = !!page.next || page.lessons.slice(index + 1).some(sibling);
              const materials = page.jobs?.find(item => item.key === lesson.jobKey)?.materials ?? [];
              const linked = lesson.materialIds ?? [];
              const resourceCount = lesson.resources.length + linked.length;
              const state = lesson.publication === "DRAFT" ? "Draft" : lesson.publication === "ARCHIVED" ? "Archived" : "Published";
              return <Disclosure key={lesson.id} textValue={lesson.title} title={<span className={workflow.lessonLabel}>
                <span>{lesson.title}<small>{[!job && (lesson.jobTitle ?? "General training"), lesson.division.name,
                  !job && lesson.level && "Level " + lesson.journeyLevel + " · " + lesson.level.title,
                  resourceCount + (resourceCount === 1 ? " resource" : " resources"),
                  lesson.practiceTasks.length + (lesson.practiceTasks.length === 1 ? " task" : " tasks")].filter(Boolean).join(" · ")}</small></span>
                <span className={workflow.badge} data-state={state}>{state}</span>
              </span>}>
              <div className={styles.stack}><LessonResources items={lesson.resources} id={lesson.id} base={base}/>
                {linked.length > 0 && <div className={workflow.row}><strong>Linked training materials</strong>
                  {linked.map(id => <span key={id}>{materials.find(item => item.id === id)?.title ?? "Unavailable on the current posting"}</span>)}
                </div>}
                <LessonPractice tasks={lesson.practiceTasks}/>
                {page.areas.some(area => area.id === lesson.divisionId) &&
                  <><AdminNavLink href={lessonsHref + "&editLesson=" + encodeURIComponent(lesson.id)}>Edit lesson, tasks and resources</AdminNavLink>
                    <LessonActions jobKey={jobKey} id={lesson.id} publication={lesson.publication} revision={lesson.managementRevision}
                      canMoveUp={canMoveUp} canMoveDown={canMoveDown}/></>}</div>
            </Disclosure>})}
            {query.lessonAfter && <AdminNavLink back href={href("lessons")}>First lessons</AdminNavLink>}
            {page.next && <AdminNavLink href={href("lessons") + "&lessonAfter=" + encodeURIComponent(page.next)}>Next lessons</AdminNavLink>}
          </>}
        </section>}
  </section>;
}

type AssignedLessonsProps = Props & { level?: LessonSelection; returnHref?: string };

export async function AdvisorAssignedLessons(props: AssignedLessonsProps) {
  return (await loadAdvisorLessons(props)).content;
}

export async function loadAdvisorLessons({ userId, base, query, level, returnHref }: AssignedLessonsProps) {
  const cursor = typeof query.lessonAfter === "string" ? query.lessonAfter : undefined;
  const focus = typeof query.lesson === "string" && query.lesson !== "first" ? query.lesson : undefined;
  const result = await dashboardRead(() => focus && level ? advisorTraining.assigned(userId, cursor, level, focus)
    : level ? advisorTraining.assigned(userId, cursor, level) : advisorTraining.assigned(userId, cursor));
  if (result.status === "UNAVAILABLE") return { hasLessons: false, content: <Feedback>Your lessons could not be loaded. Refresh to try again.</Feedback> };
  const page = result.data;
  const levelUrl = returnHref ?? (level && "position" in level && level.position !== undefined ? base + "?" + new URLSearchParams({ view: "job-space", tab: "journey", reference: level.reference, level: String(level.position) }) : "");
  if (result.status === "UNAUTHORIZED" && returnHref) return { hasLessons: false, content: <Feedback>These job lessons are unavailable for your account.</Feedback> };
  const outline = returnHref && page?.outline?.map(({ id, title, jobKey }, index, all) => {
    const start = Math.floor(index / lessonPageSize) * lessonPageSize;
    const params = new URLSearchParams({ lesson: id, ...(start && { lessonAfter: all[start - 1].id }) });
    return { id, title, jobKey, href: returnHref + "&" + params + "#lesson-" + encodeURIComponent(id) };
  });
  if (outline && outline.length && page?.learning && (page.learning.needsStart || page.learning.expired)) {
    return { hasLessons: true, content: <section id="advisor-lessons" className={styles.section} aria-label="Published lessons">
      <TimedLessonList lessons={outline} cycle={page.learning.attempt}/>
    </section> };
  }
  if (!page || !page.lessons.length && !outline?.length) return { hasLessons: false,
    content: level && cursor ? <Link href={levelUrl}>Return to the first lessons</Link> : null };
  const access = level && ("jobKey" in level ? level : level.reference);
  const linked = page.lessons.some(item => item.materialIds?.length)
    ? (await dashboardRead(() => applicationService.jobResources(userId, access))).data ?? [] : [];
  const unlocked = page.learning && new Set(page.learning.unlockedIds);
  const loaded = new Map(page.lessons.map(lesson => [lesson.id, lesson]));
  return { hasLessons: true, content: <section id="advisor-lessons" className={styles.section} aria-label={returnHref ? "Published lessons" : "Training resources"}>{!returnHref && <h2>{level ? "Lessons and resources" : "Training resources"}</h2>}
    {(outline || page.lessons).map((item, index) => {
      if (item.jobKey && unlocked && !unlocked.has(item.id))
        return <LockedLesson key={item.id} id={item.id} title={item.title} previous={index}/>;
      const lesson = loaded.get(item.id);
      if (!lesson) return "href" in item && <div className={lessonStyles.lesson} id={"lesson-" + item.id} key={item.id}>
        <Link href={item.href} className={lessonStyles.openLesson}><BookOpen size={18} aria-hidden/>
          <span>{item.title}{item.jobKey === null && <small className={styles.lessonAudience}>Shared training</small>}</span>
          <ChevronDown size={16} aria-hidden/>
        </Link>
      </div>;
      const study = returnHref && lesson.jobKey ? page.learning : undefined;
      const tasks = participantPractice(lesson.practiceTasks, lesson.attempts, study);
      const reading = study && !lesson.practiceTasks.length;
      const marked = lesson.progress?.[0]?.completedAt;
      const complete = marked && (!study?.startedAt || study.attempt <= 1 || marked >= study.startedAt) &&
        (!study?.deadline || marked < study.deadline);
      const status = reading ? complete ? "Complete" : "Reading" : progressLabel(tasks.filter(task =>
        task.current !== null || task.id === "legacy" && task.latest));
      const title = <span>{lesson.title}{returnHref && lesson.jobKey === null && <small className={styles.lessonAudience}>Shared training</small>}{status && " · " + status}{!returnHref && <small className={styles.lessonAudience}>{lesson.jobTitle ? "Job · " + lesson.jobTitle + (lesson.level ? " · Level " + lesson.journeyLevel + " · " + lesson.level.title : "") : "General training"}</small>}</span>;
      const source = linked.find(group => group.jobKey === lesson.jobKey);
      const materials = source?.resources.filter(item => lesson.materialIds?.includes(item.id)) ?? [];
      const body =
        <div className={styles.stack}>
          <LessonResources items={lesson.resources} id={lesson.id} base={base}/>
          {source && lesson.jobKey && materials.length > 0 && <PostingMaterials base={base} title="Training" resources={materials}
            access={typeof access === "object" ? { levelJob: lesson.jobKey } : { jobApplication: source.reference }}
            job={typeof access === "object" ? lesson.jobKey : undefined} origin={{ lesson: lesson.id }} view="training-resources"/>}
          {!!lesson.materialIds?.length && materials.length < lesson.materialIds.length && <Feedback tone="warning">A linked training material is unavailable. Contact support if you need it.</Feedback>}
          {reading && !complete && <LessonButton id={lesson.id} cycle={study.attempt}/>}
          {tasks.length > 0 && <div className={styles.stack}>
            <h3>{tasks.length === 1 ? "Practice task" : "Practice tasks"}</h3>
            {tasks.map(task => <PracticeCard key={task.id} base={base} lessonId={lesson.id} task={task}/>)}
          </div>}
        </div>;
      return returnHref ? <JobLesson key={lesson.id + ":" + study?.attempt} id={lesson.id} cycle={study?.attempt}
        title={title} open={query.lesson === lesson.id || (query.lesson === "first" && index === 0)}>{body}</JobLesson> : <Disclosure key={lesson.id} title={title} textValue={lesson.title}>{body}</Disclosure>;
    })}
    {!outline && page.next && <Link href={level ? levelUrl + "&lessonAfter=" + encodeURIComponent(page.next) + (returnHref ? "#job-lessons" : "") : older(base, query, "training-resources", page.next)}>{returnHref ? "More lessons" : "Older lessons"}</Link>}
  </section> };
}
