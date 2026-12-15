import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { ArrowRight, ChevronRight, Inbox, Mail, SquarePen } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { CommunicationFilters } from "@client/app/app/nicejobs/communication-filters";
import { formatUserTime } from "@client/lib/timezone";
import type { knowledgeService } from "@server/services/nicejobs/knowledge";
import styles from "@client/app/app/nicejobs/communications.module.css";

const folders = [
  ["", "All messages"], ["DRAFT", "Drafts"], ["IN_REVIEW", "In review"], ["SCHEDULED", "Scheduled"],
  ["PUBLISHED", "Published"], ["ARCHIVED", "Archived"], ["EXPIRED", "Expired"],
] as const;
const audiences: Record<string,string> = {
  COMPANY: "Company-wide", DIVISION: "Division-wide", JOB: "Job", JOB_VERSION: "Job version",
  REGISTERED_USER: "Registered participant", ASSIGNMENT: "Job participant", MANAGER_GROUP: "Manager’s team",
};
type Inbox = Awaited<ReturnType<typeof knowledgeService.list>>;
type Filters = Record<string, string | undefined>;

export function CommunicationInbox({ base, href, list, scope, filters, canCreate, organizations }: {
  base: string; href: (params?: Filters) => string; list: Inbox; scope: Record<string,string>;
  filters: Filters; canCreate: boolean; organizations: {id:string;name:string}[];
}) {
  const { status = "", search = "", priority = "", required, cursor } = filters;
  const filtered = Boolean(search || priority || required === "true");
  const groupName = new Map(organizations.map(org => [org.id, org.name]));
  const emptyTitle = filtered ? "No matching messages" : ({
    DRAFT: "No drafts", IN_REVIEW: "No messages in review", SCHEDULED: "No scheduled messages",
    PUBLISHED: "No published messages", ARCHIVED: "No archived messages", EXPIRED: "No expired messages",
  }[status] ?? "No messages yet");
  return <section className={styles.workspace}>
    <header className={styles.header}><h1>Participant communications</h1>
      {canCreate && <Anchor className={styles.compose} href={href({...filters, panel:"create"})}><SquarePen size={17}/>New message</Anchor>}
    </header>
    <section className={styles.mailbox} aria-label="Message list">
      <AdminTabNav className={styles.folders} aria-label="Message status">
        {folders.map(([value,label]) => <Anchor key={value} href={href({...filters, status:value, cursor:undefined})}
          aria-current={status === value ? "page" : undefined}>{label}</Anchor>)}
      </AdminTabNav>
      <CommunicationFilters key={[status, search, priority, required].join("|")} action={base}
        scope={{...scope, ...(status && {status})}} search={search} priority={priority} required={required === "true"} resetHref={href({status})}/>
      {list.records.length ? <ul className={styles.messages}>{list.records.map(record => {
        const audience = record.jobVersion ? record.jobVersion.title + " · v" + record.jobVersion.number
          : record.recipientGroup?.name ?? record.job?.code ?? audiences[record.audience] ?? record.audience;
        const coverage = record.visibility === "MANAGEMENT" ? "Management only" : audience;
        return <li key={record.id}><Anchor className={styles.message} href={href({...filters, versionId:record.id})}>
          <span className={styles.icon}><Mail size={19} aria-hidden="true"/></span>
          <span className={styles.content}><strong>{record.title}</strong>
            {record.preview && <span className={styles.preview}>{record.preview}</span>}
            <small>{[coverage,groupName.get(record.organizationId),record.requiredAck && "Acknowledgement required",
              ["HIGH","CRITICAL"].includes(record.priority) && (record.priority === "HIGH" ? "High priority" : "Critical priority")].filter(Boolean).join(" · ")}</small>
          </span>
          <span className={styles.metadata}><span className={styles.status} data-status={record.status}>
            {record.status === "DRAFT" ? "Draft" : folders.find(([value]) => value === record.status)?.[1] ?? record.status}</span>
            <time dateTime={record.updatedAt.toISOString()}>{formatUserTime(record.updatedAt, list.timezone)}</time></span>
          <ChevronRight size={16} aria-hidden="true"/>
        </Anchor></li>;
      })}</ul> : <div className={styles.empty}><span className={styles.emptyIcon}><Inbox size={28} strokeWidth={1.65}/></span>
        <h2>{cursor ? "No more messages" : emptyTitle}</h2>
        {filtered ? <Anchor href={href({status})}>Clear filters</Anchor> : (status || cursor) ? <Anchor href={href()}>View all messages</Anchor>
          : canCreate && <p>Use New message to write a draft and choose its recipients.</p>}
      </div>}
      {list.nextCursor && <div className={styles.pages}><Anchor href={href({...filters, cursor:list.nextCursor})}>Next messages <ArrowRight size={15}/></Anchor></div>}
    </section>
  </section>;
}
