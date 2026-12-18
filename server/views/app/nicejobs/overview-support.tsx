import { HelpResources, JobHelp } from "./job-help";
import { PlanningHeading } from "./planning-summary";
import { BookOpen, ChevronRight, CircleHelp, Landmark, MessageCircle, MessagesSquare, Ticket, type LucideIcon } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Faq } from "@client/app/sites/jobs-ui/faq-item";
import { jobsContact, signupQuestions } from "@client/app/sites/jobs-ui/landing-data";
import type { OverviewPageProps } from "./overview-types";
import styles from "@client/app/app/nicejobs/overview.module.css";
import accountStyles from "@client/app/app/nicejobs/overview-account.module.css";

const topics = [
  { key: "chat", title: "Chat with Support", description: "Get help with your next step", icon: MessagesSquare },
  { key: "request", title: "Raise a Request", description: "Report an issue or ask a question", icon: Ticket },
  { key: "payout", title: "Bank and payouts", description: "Update your account or check a payment", icon: Landmark },
  { key: "faqs", title: "FAQs", description: "Find quick answers", icon: CircleHelp },
  { key: "tutorials", title: "Tutorials", description: "How to use NICEJOBS", icon: BookOpen },
] satisfies { key: string; title: string; description: string; icon: LucideIcon }[];

const answers = [
  { key: "levels", label: "My job levels", text: "Each unlocked level gives you the job details, lessons, My Leads and Marketing Kit. Check a locked level to see its requirements.", view: "journey-map", action: "Open Your Levels" },
  { key: "training", label: "Training", text: "Open a lesson in your job level to find its resources and practice tasks.", view: "journey-map", action: "Open job lessons" },
  { key: "earnings", label: "Earnings", text: "My Earnings shows the earnings recorded for your account. For a question about a specific payment, include its reference when you contact the team.", view: "earnings-overview", action: "View earnings" },
];

export function OverviewSupport({ base, query, worker, realm, requests, userId, context }: Pick<OverviewPageProps, "base" | "query" | "worker"> & {
  userId?: string; realm?: OverviewPageProps["realm"]; context?: OverviewPageProps["context"];
  requests?: React.ReactNode;
}) {
  const job = realm === "jobs" && typeof query.helpJob === "string" ? query.helpJob.slice(0, 256) : "";
  const help = base + "?view=worker-help" + (job ? "&helpJob=" + encodeURIComponent(job) : "");
  const levels = base + "?view=journey-map";
  const selectedLevel = job ? base + "?" + new URLSearchParams({ view: "level-details", job }) : undefined;
  const availableTopics = topics.filter(item => item.key !== "payout" || realm === "jobs");
  const topic = availableTopics.find(item => item.key === query.topic);
  const answer = answers.find(item => item.key === query.question);
  return <div className={styles.page}>
    <PlanningHeading title="Get Help" context="Choose a topic or send the support team a request."/>
    {realm === "jobs" && userId && <JobHelp userId={userId} base={base} timezone={context?.account.timezone ?? "UTC"}
      jobKey={job} topic={topic?.key}/>}
    <div className={accountStyles.helpBody}>
      <nav aria-label="Support options" className={accountStyles.helpOptions}>
        {availableTopics.map(({key, title, description, icon: Icon}) => <Link key={key} href={help + "&topic=" + key + "#support-topic"} prefetch={false}
          className={accountStyles.helpOption} aria-current={topic?.key === key ? "page" : undefined}>
          <span className={styles.icon}><Icon size={20} /></span><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={17}/>
        </Link>)}
      </nav>
      {topic && <section id="support-topic" className={styles.card} aria-labelledby="support-heading">
        <h2 id="support-heading">{topic.title}</h2>
        {topic.key === "payout" && <>
          <p>Add or update the account holder, account number and IFSC in your profile. Have your Nice Jobs sign-in PIN ready to save the details.</p>
          <div className={styles.actions}>
            <Link className={styles.button} href={base + "?view=worker-profile&section=payout#profile-preference"}>Manage bank details</Link>
            <Link className={styles.secondary} href={base + "?view=worker-payouts"}>View payout records</Link>
          </div>
          <p>For a missing or unexpected payment, share its payout reference if you have one. Keep your bank account number and PIN private.</p>
          <Link href={help + "&topic=request#support-topic"}>Raise a payout question</Link>
        </>}
        {topic.key === "chat" && <>
          <p><MessageCircle size={16} className="inline" /> The NICEJOBS help guide can point you to the right page. What do you need help with?</p>
          <div className={styles.actions}>{answers.map(item => <Link key={item.key} className={styles.secondary} href={help + "&topic=chat&question=" + item.key + "#support-topic"}>{item.label}</Link>)}</div>
          {answer && <><p>{answer.text}</p><Link className={styles.button} href={base + "?view=" + answer.view}>{answer.action}</Link></>}
          <p className={styles.muted}>To speak to the team, call <Anchor href={jobsContact.phone.href}>{jobsContact.phone.label}</Anchor> or <Link href={help + "&topic=request#support-topic"}>raise a request</Link>.</p>
        </>}
        {topic.key === "request" && (requests ?? <>
          <p>Email the NICEJOBS team with your question and, if available, the job name, task or payout reference.</p>
          <div className={styles.actions}><Anchor className={styles.button} href={"mailto:" + jobsContact.email + "?subject=NICEJOBS%20support%20request"}>Email support</Anchor>
          {worker && <Link href={base + "?view=my-day#my-blockers"} className={styles.secondary}>Report a work blocker</Link>}</div>
          <small className={styles.muted}>{jobsContact.email}</small>
        </>)}
        {topic.key === "faqs" && <Faq questions={[...signupQuestions, { question: "When will I see earnings?", answer: "Your wallet shows earnings recorded under the published incentive policy. You can check the selected month and your payout history in My Earnings." }]} />}
        {topic.key === "tutorials" && <div className={styles.list}>{[
          [selectedLevel ? selectedLevel + "&tool=lessons" : levels, "Start a job lesson", "Open your level and choose the first unlocked lesson."],
          [selectedLevel ? selectedLevel + "&tool=share-resources" : levels, "Find marketing materials", "Use the Marketing Kit for your job."],
          [selectedLevel ? selectedLevel + "&tool=level-leads" : levels, "Track an enquiry", "Find your leads and review their current status."],
        ].map(([href, title, text]) => <Link key={title} className={accountStyles.helpOption} href={href}>
          <BookOpen size={18}/><span><strong>{title}</strong><small>{text}</small></span><ChevronRight size={16}/>
        </Link>)}</div>}
      </section>}
    </div>
    {realm === "jobs" && <HelpResources/>}
  </div>;
}
