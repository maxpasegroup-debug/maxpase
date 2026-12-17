import { LinkButton } from "@client/components/ui/link-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { earningPlanSetupHref, personalPlanSteps } from "@server/services/nicejobs/journey-profile";
import { accountPreferences } from "@server/services/account/preferences";
import { initialEarningPlan } from "@server/services/nicejobs/initial-earning-plan";
import { completeInitialEarningPlanAction } from "@server/view-actions/ssr-function";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import { JourneyPlan } from "@server/views/app/nicejobs/journey-plan";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import styles from "@client/app/sites/[site]/signup/earning-plan.module.css";

export const metadata = { title: "My earning opportunity | NICEJOBS", robots: { index: false, follow: false } };
export default async function InitialEarningPlanPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ opportunity?: string; error?: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  const { opportunity, error } = await searchParams;
  const [account, choices] = await Promise.all([accountPreferences.account(session.userId), initialEarningPlan.choices(session.userId)]);
  if (!account.journey.applicant) redirect(paths.signup + "/about-you");
  if (!account.journey.ecosystemComplete) redirect(paths.signup + "/next");
  if (!account.target || !account.journey.preferences) redirect(earningPlanSetupHref(paths.gateway));
  const selected = choices.find(choice => choice.reference === opportunity);
  const plan = selected && await initialEarningPlan.plan(session.userId, selected.reference);
  const path = paths.signup + "/target-complete";
  return <JobsAuthShell sidebar="none" paths={paths} workspaceHref={paths.gateway} mode="signup" eyebrow="My earning plan"
    title={plan ? "Review your 30-day plan" : "Review your personal plan"}
    description={plan ? "Check your milestones and daily activities before you start." : "Check your target and the steps you can take towards your first application."}>
    <section className={styles.content} aria-label="Plan review">
      {error && <Feedback tone="danger">Your plan could not be saved. Review your selection and try again.</Feedback>}
      {opportunity && !selected && <Feedback tone="warning">This opportunity is unavailable. You can still save your personal plan.</Feedback>}
      {plan ? <>
        <JourneyPlan plan={plan}/>
        <div className={styles.actions}>
          <Form action={completeInitialEarningPlanAction}>
            <HiddenField name="focus" value={plan.focus ?? "Learn the approved material"}/><HiddenField name="opportunity" value={plan.reference}/>
            <SubmitButton color="primary" className={styles.primary} pendingLabel="Starting journey…">Start my journey</SubmitButton>
          </Form>
          <LinkButton variant="light" className={styles.secondary} href={path}>Change opportunity</LinkButton>
        </div>
      </> : <>
        <dl className={styles.metrics}>
          <div><dt>Monthly planning target</dt><dd>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(account.target)}</dd></div>
          <div><dt>Daily time</dt><dd>{dailyAvailabilityLabel(account.journey.preferences.minutes)}</dd></div>
        </dl>
        <div className={styles.group}><h2>Your reason</h2><p>{account.journey.preferences.reason}</p></div>
        <div className={styles.group}><h2>First steps</h2>
          <ol className={styles.steps}>{personalPlanSteps.map(step => <li key={step}>{step}</li>)}</ol></div>
        <p className={styles.note}>Earnings depend on eligible, verified performance under the policy for an assigned opportunity.</p>
        <div className={styles.actions}>
          <Form action={completeInitialEarningPlanAction}><HiddenField name="plan" value="personal"/>
            <SubmitButton color="primary" className={styles.primary} pendingLabel="Saving plan…">Save personal plan</SubmitButton></Form>
          <LinkButton variant="light" className={styles.secondary} href={earningPlanSetupHref(paths.gateway)}>Edit goal and daily time</LinkButton>
        </div>
        {choices.length > 0 && <section className={styles.choices}><h2>Accepted opportunities</h2>
          {choices.map(choice => <article className={styles.card} key={choice.reference}><div className={styles.cardBody}>
            <h3>{choice.title}</h3><p>{choice.division}</p>
            <NativeDisclosure title="Opportunity terms"><OpportunityDisclosure disclosure={choice.disclosure}/></NativeDisclosure>
            <LinkButton variant="bordered" className={styles.secondary} href={path + "?opportunity=" + encodeURIComponent(choice.reference)}
              aria-label={"Review plan for " + choice.title}>Review opportunity plan</LinkButton>
          </div></article>)}</section>}
      </>}
    </section>
  </JobsAuthShell>;
}
