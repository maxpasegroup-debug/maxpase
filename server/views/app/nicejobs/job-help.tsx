import { BookOpen, Download, Megaphone, MessageCircle, UsersRound, Video, Wallet } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Faq } from "@client/app/sites/jobs-ui/faq-item";
import { jobsContact } from "@client/app/sites/jobs-ui/landing-data";
import { canStudyRole } from "@client/lib/job-level-requirement";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { Feedback } from "@client/components/ui/feedback";
import { formatUserTime } from "@client/lib/timezone";
import s from "@client/app/app/nicejobs/level-workflow.module.css";

const videos = [
  { id: "lessons", title: "Finish a lesson and unlock the next", text: "Choose your job, open the first lesson, submit each task and check your feedback." },
  { id: "leads", title: "From enquiry to verified admission", text: "Share your link, schedule a follow-up, report an admission and check My Earnings." },
];

export function HelpResources() {
  return <section className={s.panel} id="help-resources">
    <h2 className={s.heading}><Video size={19}/>Video guides</h2>
    <div className={s.grid}>{videos.map(video => <div key={video.id} className={s.row}>
      <video aria-label={video.title} controls muted playsInline preload="metadata" src={"/images/help/" + video.id + ".mp4"}/>
      <strong>{video.title}</strong><small>24 sec · {video.text}</small>
    </div>)}</div>
    <div className={s.actions}>
      <Anchor download href="/images/help/nicejobs-quick-guide.txt"><Download size={16}/>Participant guide</Anchor>
      <Anchor download href="/images/help/follow-up-template.csv"><Download size={16}/>Follow-up template</Anchor>
    </div>
  </section>;
}

export async function JobHelp({ userId, base, jobKey, timezone, topic }: { userId: string; base: string; jobKey?: string; timezone: string; topic?: string }) {
  const { data, status } = await dashboardRead(() => applicationService.levelCatalog(userId));
  const jobs = (data?.records ?? []).flatMap(job => {
    if (job.disclosure?.journey?.prerequisite && !data?.eligibility.get(job.id)?.eligible) return [];
    const choices = job.roles?.length ? job.roles.filter(canStudyRole).map(role => ({
      key: journeyJobKey(job.code, role.id), title: role.title, incentive: role.incentive,
    })) : [{ key: job.code, title: job.title, incentive: "" }];
    return choices.filter(row => data?.studies.get(row.key) && !data.studies.get(row.key)?.blockedBy);
  });
  const selected = jobs.find(job => job.key === jobKey) ?? jobs[0];
  const study = selected && data?.studies.get(selected.key)?.learning;
  const name = selected?.title ?? "this job";
  const level = selected && base + "?" + new URLSearchParams({ view: "level-details", job: selected.key });
  const next = study?.next;
  const lesson = next && !study?.needsStart ? level + "&tool=lessons&lesson=" + encodeURIComponent(next.id) + "#lesson-" + next.id : level + "&tool=lessons";
  const questions = [
    { question: "How do I finish " + name + "?", answer: study?.total
      ? "You’ve completed " + study.completed + " of " + study.total + " lessons. Mark readings complete and get every practice task approved. Lessons unlock in order."
      : "Open the job under Levels and review its details. Your lessons will appear when the admin publishes them." },
    ...(study?.days ? [{ question: "How much time do I have?", answer: study.complete ? "You’ve finished the lessons for this job. You can reopen them for reference."
      : study.expired ? "Your time has run out. Open the first lesson to start again. Your earlier responses and feedback are saved."
      : study.awaitingReview ? "Your task is waiting for review. On-time submissions count when approved, even after the deadline."
      : study.deadline ? "Finish each reading and submit the remaining tasks by " + formatUserTime(study.deadline, timezone) + "."
      : "You have " + study.days + (study.days === 1 ? " day" : " days") + " from opening the first lesson. On-time submissions count if approved later." }] : []),
    { question: "Where can I see feedback or resubmit a task?", answer: "Open the review notification or return to the lesson. Read the feedback under your response, correct the requested task and select Submit revision. Earlier attempts stay in the lesson." },
    { question: "How do I bring in students?", answer: "Create your link in this job’s Marketing Kit. Enquiries go to My Leads. After enrolment, choose Report admission and submit it for verification." },
    { question: "What counts toward my earnings?", answer: (selected?.incentive ? selected.incentive + " " : "") +
      "Only verified admissions count. My Earnings shows your job incentives and any awarded bonuses." },
    { question: "How do I correct a returned admission?", answer: "Open My Leads and choose Needs correction. Read the admin feedback, update the student’s details and report the admission again." },
    { question: "When does a bonus milestone start?", answer: "The window starts when you add your first lead or when the milestone is published, whichever is later. Report admissions before the deadline. Once verified, they count toward the target even if the review finishes later." },
  ];
  const whatsapp = "https://wa.me/" + jobsContact.phone.href.replace(/\D/g, "") + "?text=" +
    encodeURIComponent("Hello NiceJobs, I need help with " + (selected?.title ?? "my job levels") + ".");
  return <section className={s.panel} id="job-help">
    <div className={s.split}><h2 className={s.heading}><BookOpen size={19}/>Help with your job</h2>
      <Anchor className={s.whatsapp} href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/>Chat on WhatsApp</Anchor>
    </div>
    {jobs.length > 0 && <nav className={s.tabs} aria-label="Choose a job for help">{jobs.map(job => <Link href={base + "?" +
      new URLSearchParams({ view: "worker-help", helpJob: job.key, ...(topic && { topic }) }) + "#job-help"} key={job.key}
      aria-current={job.key === selected.key ? "page" : undefined}>{job.title}</Link>)}</nav>}
    {status === "UNAVAILABLE" && <Feedback tone="warning">Job details could not be loaded. <Link href={base + "?view=worker-help"}>Retry</Link></Feedback>}
    {level && <nav className={s.shortcuts} aria-label={"Open tools for " + name}>
      <Link href={lesson}><BookOpen size={18}/>{study?.needsRevision ? "Review feedback" : "Job lessons"}</Link>
      <Link href={level + "&tool=level-leads"}><UsersRound size={18}/>My Leads</Link>
      <Link href={level + "&tool=share-resources"}><Megaphone size={18}/>Marketing Kit</Link>
      <Link href={base + "?view=earnings-overview"}><Wallet size={18}/>My Earnings</Link>
    </nav>}
    <Faq key={selected?.key} questions={questions}/>
  </section>;
}
