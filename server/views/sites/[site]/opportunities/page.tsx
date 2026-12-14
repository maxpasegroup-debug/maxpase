import { PostingAccessList } from "@client/app/app/nicejobs/posting-access-list";
import { ProgrammeVacancies } from "@server/views/app/nicejobs/programme-vacancies";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { notFound, redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Form } from "@client/components/ui/form";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { JobsAuthBrand } from "@client/app/sites/jobs-ui/auth-shell";
import { DiscoveryPage } from "@server/views/app/nicejobs/discovery-layout";
import ui from "@client/app/app/nicejobs/overview.module.css";
import filters from "@client/app/app/nicejobs/workspace-discovery.module.css";
import styles from "@client/app/sites/jobs-ui/public-opportunities.module.css";
import { requestPortal } from "@server/services/portals/request";
import { applicationService } from "@server/services/nicejobs/applications";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { getPortalSession } from "@server/services/portals/session";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";

export const metadata = { title: "Opportunities | Nice Jobs", description: "Published jobs at Nice Jobs" };

export default async function Opportunities({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ kind?: string; after?: string; code?: string; engagement?: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const query = await searchParams;
  if (query.kind === "internships") redirect(paths.opportunities);
  const after = typeof query.after === "string" && query.after.length <= 200 ? query.after : undefined;
  const code = typeof query.code === "string" ? query.code.trim().slice(0,40) : "";
  const engagement = query.engagement === "jobs" || query.engagement === "internships" ? query.engagement : "all";
  const url = (cursor?: string) => {
    const values = new URLSearchParams({...(code && {code}), ...(engagement !== "all" && {engagement}), ...(cursor && {after:cursor})});
    return paths.opportunities + (values.size ? "?" + values : "");
  };
  let page: Awaited<ReturnType<typeof applicationService.publicOpportunities>> | null = null;
  try { page = await applicationService.publicOpportunities({ kind: engagement, ...(code && {code}), ...(after ? { after } : {}) }); }
  catch (error) { if (!(error instanceof NiceJobsUnavailable)) throw error; }
  const session = page ? await getPortalSession(site) : null;
  return <main className={styles.page}>
    <header className={styles.bar}><JobsAuthBrand href={paths.home}/><Link href={session ? paths.gateway : paths.login}>{session ? "My workspace" : "Sign in"}</Link></header>
    <DiscoveryPage title="Opportunities" context="Explore published openings and review the terms before you apply.">
      <section className={ui.card}><Form action={paths.opportunities} method="get" key={url()} role="search" aria-label="Filter opportunities" className={filters.filters}>
        <TextField name="code" label="Exact job code" maxLength={40} defaultValue={code}/>
        <ChoiceField name="engagement" label="Engagement" defaultValue={engagement} options={[{value:"all",label:"All openings"},{value:"jobs",label:"Jobs"},{value:"internships",label:"Internships"}]}/>
        <div className={filters.actions}><Button type="submit" color="primary">Show openings</Button>{(code || engagement!=="all") && <Link href={paths.opportunities}>Clear filters</Link>}</div>
      </Form></section>
      {!page ? <Feedback tone="warning">Opportunities could not be loaded. <Link href={url(after)}>Try again</Link></Feedback>
        : page.records.length ? <div className={styles.jobs}>{page.records.map(job => <article key={job.id} className={ui.card}>
          <p>{job.code} · {job.engagement.replaceAll("_"," ").toLowerCase()}</p><h2>{job.title}</h2>
          {job.disclosure && <strong>{job.disclosure.posting?.companyName || job.disclosure.legalEmployer}</strong>}{job.description && <p>{job.description}</p>}
          <PostingAccessList roles={job.roles}/>
          <NativeDisclosure title="Review opportunity terms"><OpportunityDisclosure roles={job.roles} disclosure={job.disclosure}/></NativeDisclosure>
          <Link className={styles.apply} href={session ? paths.gateway+"?"+new URLSearchParams({view:"apply",versionId:job.id}) : paths.signup+"?"+new URLSearchParams({versionId:job.id})}>{job.roles?.some(role => role.minimumCompletedLevels) ? "View application options" : "Apply now"} <ArrowRight size={16} aria-hidden="true"/></Link>
        </article>)}</div> : <section className={ui.card}><h2>{code || engagement!=="all" ? "No openings match these filters" : "No openings available"}</h2>
          <p>{code || engagement!=="all" ? "Try another job code or select all openings." : "Published jobs will appear here when applications open."}</p></section>}
      {(after || page?.nextCursor) && <nav aria-label="Opportunity pages" className={filters.actions}>{after && <Link href={url()}>First page</Link>}{page?.nextCursor && <Link href={url(page.nextCursor)}>More opportunities</Link>}</nav>}
      <ProgrammeVacancies heading="h2"/>
    </DiscoveryPage>
  </main>;
}
