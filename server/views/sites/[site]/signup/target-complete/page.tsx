import { LinkButton } from "@client/components/ui/link-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { Button } from "@client/components/ui/primitives";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { personalPlanSteps } from "@server/services/nicejobs/journey-profile";
import { accountPreferences } from "@server/services/account/preferences";
import { initialEarningPlan } from "@server/services/nicejobs/initial-earning-plan";
import { completeInitialEarningPlanAction } from "@server/view-actions/ssr-function";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { JourneyPlan } from "@server/views/app/nicejobs/journey-plan";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import styles from "@client/app/sites/[site]/signup/initial-earning-plan.module.css";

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
  if (!account.target || !account.journey.preferences) redirect(paths.signup + "/next-stage");
  const selected = choices.find(choice => choice.reference === opportunity);
  const plan = selected && await initialEarningPlan.plan(session.userId, selected.reference);
  const path = paths.signup + "/target-complete";
  return <JobsAuthShell sidebar="none" paths={paths} mode="signup" eyebrow="MY EARNING OPPORTUNITY" title={plan ? "Make a plan for the next 30 days" : "Your personal earning plan"} description={plan ? "Review the plan for your available time and earning goal." : "Set aside time to explore the roles and prepare your first application."}>
    <section className={styles.content}>
      {error && <Feedback tone="danger">Your plan could not be saved. Review your selection and try again.</Feedback>}
      {plan ? <><JourneyPlan plan={plan}/><Anchor href={path}>Change opportunity</Anchor>
        <Form action={completeInitialEarningPlanAction}><HiddenField name="focus" value={plan.focus ?? "Learn the approved material"}/><HiddenField name="opportunity" value={plan.reference}/><Button color="primary" type="submit"><FormPendingLabel>Start My Journey</FormPendingLabel></Button></Form></>
        : <><div className={styles.target}><span>Monthly planning target</span><strong>{new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(account.target)}</strong></div>
          <article className={styles.campaign}><h2>{account.journey.preferences.minutes} minutes a day</h2><p>{account.journey.preferences.reason}</p>
            <ol className="list-decimal grid gap-2 pl-5">{personalPlanSteps.map(step=><li key={step}>{step}</li>)}</ol></article>
          <p className={styles.note}>Earnings depend on eligible, verified performance under the policy for an assigned opportunity.</p>
          <Form action={completeInitialEarningPlanAction}><HiddenField name="plan" value="personal"/><Button color="primary" type="submit"><FormPendingLabel>Save personal plan</FormPendingLabel></Button></Form>
          <Anchor href={paths.signup + "/next-stage"}>Edit target or daily time</Anchor>
          {choices.length > 0 && <h2>Plan for an accepted opportunity</h2>}
          {choices.map(choice => <article className={styles.campaign} key={choice.reference}><h2>{choice.title}</h2><p>{choice.division}</p><OpportunityDisclosure disclosure={choice.disclosure}/><LinkButton color="primary" href={path + "?opportunity=" + encodeURIComponent(choice.reference)}>Choose this opportunity</LinkButton></article>)}</>}
    </section>
  </JobsAuthShell>;
}
