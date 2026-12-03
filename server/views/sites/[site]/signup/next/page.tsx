import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { Button, Card, CardBody } from "@client/components/ui/primitives";
import { Building2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { completeOpportunityEcosystemAction } from "@server/view-actions/ssr-function";
import styles from "@client/app/sites/[site]/signup/opportunity-ecosystem.module.css";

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
  return <JobsAuthShell sidebar="none" paths={paths} mode="signup" eyebrow="NICEJOBS" title="Find your opportunity" description="NICEJOBS is operated by AIRA Skill City Private Limited. These are the two in-house roles in the initial programme.">
    <section className={styles.content} aria-label="Launch roles">
      <div className={styles.grid}>{launchRoles.map(role => <Card as="article" className={styles.card} key={role.title}><CardBody><Building2 size={18} aria-hidden="true"/><h2>{role.title}</h2><p>{role.description}</p></CardBody></Card>)}</div>
      <p className={styles.supporting}>Registration and application are free. Apply when your chosen role opens for applications.</p>
      <p className={styles.notice}>Opportunities are subject to availability, eligibility and company approval. Earnings depend on actual performance and verified results. Income is not guaranteed.</p>
      {query.error === "retry" && <Feedback tone="danger">We could not save your progress. Please try again.</Feedback>}
      <Form action={completeOpportunityEcosystemAction}><Button color="primary" className={styles.continue} type="submit"><FormPendingLabel>Continue</FormPendingLabel> <span aria-hidden="true">→</span></Button></Form>
    </section>
  </JobsAuthShell>;
}
