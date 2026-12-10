import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { notFound } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { JobsVerificationForm } from "@client/app/sites/[site]/verify-email-form";
import { pendingRegistrationChallenge } from "@server/services/auth/jobs-registration-proof";

export const metadata = { title: "Verify email | Nice Jobs", robots: { index: false, follow: false } };
export default async function VerifyEmail({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ delivery?: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const { delivery } = await searchParams;
  const challenge = delivery === "resent" ? undefined : await pendingRegistrationChallenge();
  const retry = delivery === "retry";
  return <RegistrationWorkflow current={2} paths={paths}><JobsVerificationForm paths={paths} focusOnMount={Boolean(challenge) || retry} initialChallenge={challenge}
    deliveryError={retry ? "We couldn’t send your code. Request another verification email in a few minutes." : undefined} /></RegistrationWorkflow>;
}
