import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import { futureChapters } from "@server/services/nicejobs/future-chapters";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { niceJobsService } from "@server/services/nicejobs/service";
import { JobForm } from "@client/app/app/nicejobs/job-form";

const launchRoles: Record<string, string> = {
  "JOB-001": "Academic Advisor",
  "JOB-DCM": "Defence Career Mentor"
};

export async function BossJobSetup({ userId, base, realm, companiesHref, productsHref }: { userId: string; base: string; realm: string; companiesHref?: string; productsHref?: string }) {
  const [options, roles, previews] = await Promise.all([niceJobsService.options(userId), niceJobsService.launchSetup(userId), dashboardRead(() => futureChapters.read(userId))]);
  const recorded = roles.filter(role => role.version);
  return <section className="nj-workspace" aria-labelledby="job-setup-heading">
    <header><p>Boss / Nice Jobs</p><h1 id="job-setup-heading">Set up launch jobs</h1><p>Complete each role in order. A draft is never shown as an open job.</p></header>
    <nav aria-label="Launch job registries">
      {companiesHref && <p><Link href={companiesHref}>Company and brand registry</Link></p>}
      {productsHref && <p><Link href={productsHref}>Products and programmes</Link></p>}
    </nav>
    <p>Verify the programme, fees, taxes and written terms before linking a partner opportunity.</p>
    <ol className="nj-setup-stages" aria-label="Job setup steps"><li>Employer and role</li><li>Terms and manager</li><li>Orientation</li><li>Training</li><li>Human review and publication</li></ol>
    {roles.map(({ code, version, setup }) => {
      const status = version?.publishedAt ? version.template.status : version?.status ?? "NOT CREATED";
      const issues = setup?.issues ?? ["Create the unpublished job draft."];
      const current = !!version?.publishedAt && version.template.publishedVersionId === version.id && version.template.status === "PUBLISHED" && setup?.ready;
      return <article className="nj-programme-checklist" key={code} aria-labelledby={`job-${code}`}>
        <header><h2 id={`job-${code}`}>{version?.title ?? launchRoles[code]}</h2><span className="nj-setup-status">{current ? "Open" : status.replaceAll("_", " ")}</span></header>
        <p>{code}{version ? ` · version ${version.number}` : " · no draft recorded"}</p>
        {version && setup && <Feedback>{setup.ready ? "Configuration complete; authorized review and publication are still required." : `${issues.length} setup requirements remain. This job cannot open.`}</Feedback>}
        {issues.length > 0 && <><h3>What is missing</h3><ul>{issues.map((issue, index) => <li key={`${code}-${index}`}>{issue}</li>)}</ul></>}
        {version && <Link href={`${base}?view=templates&versionId=${encodeURIComponent(version.id)}&companyId=${encodeURIComponent(options.companyId)}`}>Configure and review this job</Link>}
      </article>;
    })}
    {recorded.length < 2 && options.canSeedLaunch && <JobForm realm={realm} operation="seed-launch" label={recorded.length ? "Create missing launch draft" : "Create the two launch drafts"} confirm />}
    {previews.data?.canPublish && <JourneyPublicationForm realm={realm} welcome={previews.data.welcome} chapters={previews.data.chapters} expected={previews.data.expected}/>}
    <p>Other historical jobs remain in the job registry. They are outside this launch setup.</p>
  </section>;
}
