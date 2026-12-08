import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { notFound } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { JobsResendVerificationForm } from "@client/app/sites/[site]/verify-email-form";

export const metadata = { title: "Verify email | Nice Jobs", robots: { index: false, follow: false } };
export default async function VerifyEmail({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  return <RegistrationWorkflow current={2} paths={paths}><JobsResendVerificationForm paths={paths} /></RegistrationWorkflow>;
}
