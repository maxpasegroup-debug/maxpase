import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Card, CardBody } from "@client/components/ui/primitives";
import { ArrowRight } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { completeOpportunityEcosystemAction } from "@server/view-actions/ssr-function";
import styles from "@client/app/sites/[site]/signup/earning-plan.module.css";

export const metadata = { title: "Opportunity ecosystem | Nice Jobs", robots: { index: false, follow: false } };

const launchRoles = [
  { title: "Academic Advisor", description: "Support AIRA Startup Skool’s PBA admissions. Practise counselling learners, explaining the programme and following up on enquiries." },
  { title: "Defence Career Mentor", description: "Guide aspirants through verified preparation pathways and coordinate learner follow-ups." }
];

export default async function OpportunityEcosystem({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ error?: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  const progress = await candidateAboutYou.readOnboardingProgress(session.userId);
  if (!progress.aboutYou) redirect(`${paths.signup}/about-you`);
  const query = await searchParams;
  return <JobsAuthShell sidebar="none" paths={paths} workspaceHref={paths.gateway} mode="signup" eyebrow="Earning plan · Step 1 of 3" title="Explore the programme roles" description="AIRA Skill City Private Limited operates NICEJOBS. Its initial programme includes two in-house roles.">
    <section className={styles.content} aria-label="Launch roles">
      <div className={styles.grid}>{launchRoles.map(role => <Card as="article" shadow="none" className={styles.card} key={role.title}><CardBody className={styles.cardBody}><h2>{role.title}</h2><p>{role.description}</p></CardBody></Card>)}</div>
      <aside className={styles.terms}><h2>Before you apply</h2>
        <p>Registration and application are free. You can apply when a role opens. Availability, eligibility and company approval determine which opportunities you can take.</p>
        <p>Earnings depend on verified performance. Income is not guaranteed.</p></aside>
      {query.error === "retry" && <Feedback tone="danger">We could not save your progress. Please try again.</Feedback>}
      <Form action={completeOpportunityEcosystemAction}><SubmitButton color="primary" className={styles.primary} pendingLabel="Saving progress…" endContent={<ArrowRight size={18} aria-hidden="true"/>}>Set earning goal</SubmitButton></Form>
    </section>
  </JobsAuthShell>;
}
