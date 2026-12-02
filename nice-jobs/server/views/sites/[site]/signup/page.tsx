import { notFound } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { SignupIntroduction } from "@client/app/sites/jobs-ui/signup-introduction";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";
import { redirect } from "next/navigation";
import { developmentPinSignup } from "@server/services/auth/development-signup";
import { hasJobsIntroCompletion } from "@server/services/auth/jobs-intro-proof";

export async function generateMetadata({ params }: { params: Promise<{ site: string }> }) { const { site } = await requestPortal((await params).site); return { title: site.id === "startup" ? "Begin your journey | AIRA Startup Skool" : "Create applicant account | Nice Jobs", robots: { index: false, follow: false } }; }
export default async function ApplicantSignup({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ intro?: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const completed = await hasJobsIntroCompletion();
  if ((await searchParams).intro === "1") return <SignupIntroduction completed={completed} paths={paths} localPinSignup={developmentPinSignup()} />;
  if (!completed) redirect(paths.signup + "?intro=1");
  return <ApplicantPhoneSignupForm paths={paths} localPinSignup={developmentPinSignup()} />;
}
