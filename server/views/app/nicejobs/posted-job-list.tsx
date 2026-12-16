import { ArrowRight, BriefcaseBusiness, Building2, Clock3, LockKeyhole, MapPin, UsersRound } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { canApplyToRole, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { participantWorkspaceHref } from "@client/lib/job-application-navigation";
import type { MissionOpening } from "@server/services/nicejobs/participant-journey-read";
import s from "@client/app/app/nicejobs/participant-job-board.module.css";

export function PostedJobList({ base, openings, timezone = "UTC" }: {
  base: string; openings: MissionOpening[]; timezone?: string;
}) {
  const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: timezone });
  return <ul className={s.cards}>{openings.map(({ versionId, title, company, division, location, publishedAt, slots, role }) => {
    const locked = role && !canApplyToRole(role);
    const params = locked ? new URLSearchParams({ view: "journey-map" })
      : new URLSearchParams({ view: role ? "apply" : "opportunity-details", versionId, ...(role && { postingRoleId: role.id }) });
    return <li key={versionId + (role?.id ?? "")}><Link className={s.card} href={participantWorkspaceHref(base, params)} prefetch={false}>
      <div className={s.cardTop}><span className={s.cardIcon}><Building2 size={19} aria-hidden="true"/></span><span>{division || company}</span></div>
      <h3>{title}</h3>
      <div className={s.facts}>
        {location && <span><MapPin size={14} aria-hidden="true"/>{location}</span>}
        {slots !== undefined && <span><UsersRound size={14} aria-hidden="true"/>{slots + (slots === 1 ? " opening" : " openings")}</span>}
        {!!role?.minimumCompletedLevels && <span><LockKeyhole size={14} aria-hidden="true"/>{levelRequirementLabel(role.minimumCompletedLevels)}</span>}
      </div>
      <div className={s.cardFoot}>{publishedAt && <time dateTime={publishedAt.toISOString()}><Clock3 size={13} aria-hidden="true"/>Posted {dateFormat.format(publishedAt)}</time>}
        <span className={s.cardAction}>{locked ? "View my journey" : "View job"}<ArrowRight size={15} aria-hidden="true"/></span></div>
    </Link></li>;
  })}</ul>;
}

export function JobBoard({ base, openings, title, timezone, retryHref }: {
  base: string; openings: MissionOpening[] | null; title: string; timezone: string; retryHref: string;
}) {
  const more = openings?.slice(3) ?? [];
  return <section className={s.board} aria-labelledby="participant-jobs" id="job-openings">
    <header className={s.boardHead}><h2 id="participant-jobs"><BriefcaseBusiness size={22} aria-hidden="true"/>{title}</h2>
      <Link href={base + "?view=opportunities"}>Explore all jobs <ArrowRight size={16} aria-hidden="true"/></Link></header>
    {openings?.length ? <PostedJobList base={base} openings={openings.slice(0, 3)} timezone={timezone}/>
      : <p className={s.empty}>{openings ? "No jobs are open here right now." : <>Jobs couldn’t load. <Anchor href={retryHref}>Try again</Anchor></>}</p>}
    {more.length > 0 && <details className={s.more}><summary>Show {more.length} more {more.length === 1 ? "job" : "jobs"}</summary>
      <PostedJobList base={base} openings={more} timezone={timezone}/></details>}
  </section>;
}
