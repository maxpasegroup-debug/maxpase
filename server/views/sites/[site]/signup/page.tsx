import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { redirect } from "next/navigation";
import { hasJobsIntroCompletion } from "@server/services/auth/jobs-intro-proof";
import { notFound } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";
import { developmentPinSignup } from "@server/services/auth/development-signup";

export async function generateMetadata({ params }: { params: Promise<{ site: string }> }) { const { site } = await requestPortal((await params).site); return { title: site.id === "startup" ? "Begin your journey | AIRA Startup Skool" : "Create applicant account | Nice Jobs", robots: { index: false, follow: false } }; }
export default async function ApplicantSignup({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  if (!await hasJobsIntroCompletion()) redirect(paths.signup + "/introduction");
  return <RegistrationWorkflow current={2} paths={paths}><ApplicantPhoneSignupForm paths={paths} localPinSignup={developmentPinSignup()} /></RegistrationWorkflow>;
}
