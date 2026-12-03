import { LinkButton } from "@client/components/ui/link-button";
import { ArrowRight, Check } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import styles from "@client/app/sites/jobs-ui/auth.module.css";

export const metadata = { title: "Initial plan saved | Nice Jobs", robots: { index: false, follow: false } };
export default async function PlanComplete({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  const progress = await candidateAboutYou.readOnboardingProgress(session.userId);
  if (!progress.aboutYou) redirect(`${paths.signup}/about-you`);
  if (!progress.ecosystemCompletedAt) redirect(`${paths.signup}/next`);
  if (!progress.monthlyTargetCompletedAt) redirect(`${paths.signup}/next-stage`);
  if (!progress.initialEarningPlanCompletedAt) redirect(`${paths.signup}/target-complete`);
  return <JobsAuthShell sidebar="badge" paths={paths} mode="signup" eyebrow="INITIAL PLAN SAVED" title="Your earning goal is saved" description="Open Today to see your next activity or review the opportunities available to you.">
    <p className={styles.status}><Check size={16} aria-hidden="true"/> Your progress is saved.</p>
    <LinkButton color="primary" href={paths.gateway + "?view=home"}>Go to Today <ArrowRight size={18}/></LinkButton>
  </JobsAuthShell>;
}
