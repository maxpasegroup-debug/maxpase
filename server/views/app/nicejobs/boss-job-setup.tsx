import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { ArrowRight, BookOpen, Building2, ChevronDown, ClipboardList, GraduationCap, ShieldCheck } from "lucide-react";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { Anchor } from "@client/components/ui/navigation";
import { futureChapters } from "@server/services/nicejobs/future-chapters";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { niceJobsService } from "@server/services/nicejobs/service";
import styles from "@client/app/app/nicejobs/launch-setup.module.css";

type LaunchRole = Awaited<ReturnType<typeof niceJobsService.launchSetup>>[number];

function LaunchCard({ role: { code, version, setup }, templatesHref }: { role: LaunchRole; templatesHref: string }) {
  const definition = launchOpportunities.find(role => role.code === code)!;
  const Icon = code === "JOB-001" ? GraduationCap : ShieldCheck;
  const rawStatus = version && (version.template.status === "ARCHIVED" || version.publishedAt ? version.template.status : version.status);
  const status = rawStatus ? rawStatus.toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase()) : "No draft";
  const checks = setup?.items ?? [];
  const complete = checks.filter(item => !item.issues.length).length;
  const issues = setup?.issues ?? [];
  const needsSetup = issues.length > 0 && rawStatus === "DRAFT";
  const href = version ? templatesHref + "&versionId=" + encodeURIComponent(version.id) : undefined;

  return <article className={styles.card} aria-labelledby={"launch-" + code}>
    <div className={styles.cardBody}>
      <div className={styles.cardTop}><span className={styles.icon}><Icon size={25} aria-hidden="true"/></span>
        <span className={styles.status} data-status={rawStatus}>{status}</span></div>
      <div><p className={styles.brand}>{definition.name}</p><h2 id={"launch-" + code}>{version?.title ?? definition.role}</h2>
        <p className={styles.meta}>{code}{version && <> · Version {version.number} · {version.template.visibility === "PUBLIC" ? "Public" : "Internal"}</>}</p></div>
      {checks.length > 0 && <label className={styles.progress}><span>Publication checklist <strong>{complete} / {checks.length}</strong></span>
        <progress value={complete} max={checks.length}/></label>}
      {issues.length ? <details className={styles.requirements}><summary>{issues.length} outstanding {issues.length === 1 ? "requirement" : "requirements"} <ChevronDown size={16}/></summary>
        <ul>{issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></details>
        : <p className={styles.note}>{!version ? "A launch draft is required to configure this role." : setup?.ready ? "All setup requirements are complete." : "Review the role configuration."}</p>}
    </div>
    {href && <div className={styles.cardFooter}><Anchor className={styles.action} href={href + "&section=" + (needsSetup ? "setup" : "publication")}>
      {needsSetup ? "Continue setup" : "Review publication"} <ArrowRight size={16} aria-hidden="true"/></Anchor></div>}
  </article>;
}

export async function BossJobSetup({ userId, realm, templatesHref, companiesHref, productsHref }: { userId: string; realm: string; templatesHref: string; companiesHref?: string; productsHref?: string }) {
  const [options, roles, previews] = await Promise.all([niceJobsService.options(userId), niceJobsService.launchSetup(userId), dashboardRead(() => futureChapters.read(userId))]);
  const missing = roles.filter(role => !role.version).length;
  return <section className={styles.page} aria-labelledby="job-setup-heading">
    <header className={styles.heading}><div><h1 id="job-setup-heading">Launch job setup</h1><p>Prepare each role and review its publication requirements.</p></div>
      <Anchor className={styles.library} href={templatesHref}><ClipboardList size={17} aria-hidden="true"/>Job templates</Anchor></header>
    <div className={styles.grid}>{roles.map(role => <LaunchCard key={role.code} role={role} templatesHref={templatesHref}/>)}</div>
    {missing > 0 && options.canSeedLaunch && <div className={styles.panel}><JobForm realm={realm} operation="seed-launch" label={missing === 1 ? "Create missing launch draft" : "Create launch drafts"} confirm/></div>}
    {(companiesHref || productsHref) && <nav className={styles.related} aria-label="Launch job registries">
      {companiesHref && <Anchor href={companiesHref}><Building2 size={20}/><span>Companies &amp; brands</span><ArrowRight size={16}/></Anchor>}
      {productsHref && <Anchor href={productsHref}><BookOpen size={20}/><span>Products, programmes &amp; vacancies</span><ArrowRight size={16}/></Anchor>}
    </nav>}
    {previews.data?.canPublish && <NativeDisclosure title="Edit participant journey chapters">
      <JourneyPublicationForm realm={realm} welcome={previews.data.welcome} chapters={previews.data.chapters} expected={previews.data.expected}/></NativeDisclosure>}
  </section>;
}
