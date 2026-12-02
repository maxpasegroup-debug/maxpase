import { requestPortal } from "@server/services/portals/request";
import { Link } from "@client/components/ui/navigation";
import { prisma } from "@server/models/db";
import { JobsDirectorActivationForm } from "@client/app/sites/[site]/activate/jobs-director-form";

export default async function StaffActivate({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ challenge?: string; method?: string }> }) {
  const id = (await params).site;
  if (id !== "skillcity" && id !== "labs" && id !== "jobs") throw new Error("Employee activation unavailable");
  const { site, paths } = await requestPortal(id);
  const { challenge, method } = await searchParams;
  if (id === "jobs") {
    const challengeId = typeof challenge === "string" && /^[0-9a-f-]{36}$/i.test(challenge) ? challenge : "";
    const emailOnly = method === "email";
    const record = challengeId && !emailOnly ? await prisma.emailAuthChallenge.findFirst({ where: { id: challengeId, purpose: "JOBS_DIRECTOR_EMAIL" }, select: { status: true, expiresAt: true, user: { select: { emailVerifiedAt: true, person: { select: { metadata: true } } } } } }) : null;
    let emailVerified = false;
    try { emailVerified = !!record && record.status === "CONSUMED" && !!record.user.emailVerifiedAt && JSON.parse(record.user.person?.metadata ?? "{}").staffOnboarding === "EMAIL_VERIFIED"; } catch { emailVerified = false; }
    return <main className={`portal-workspace portal-${site.theme}`}><header className="portal-header"><Link className="portal-wordmark" href={paths.home}>NICEJOBS</Link></header><section className="business-empty"><p className="eyebrow">AIRA CAREER HUB</p><h1>{emailOnly ? "Activate Nice Jobs administrator access" : "Activate NICEJOBS Director access"}</h1>
      <p>{emailOnly ? "Enter the code from your invitation email and choose a six-digit PIN." : "Verify your email and mobile number, then create your own six-digit PIN."}</p>
      <JobsDirectorActivationForm key={challengeId + method} challengeId={challengeId} emailVerified={emailVerified} emailOnly={emailOnly} login={paths.login}/>
    </section></main>;
  }
  throw new Error("Unknown portal");
}
