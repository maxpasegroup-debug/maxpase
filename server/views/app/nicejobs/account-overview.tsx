import { participantInitials } from "@client/lib/participant-language";
import type { ReactNode } from "react";
import { ChevronRight, Clock3, Fingerprint, type LucideIcon } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { ProfileMenu } from "@client/app/app/nicejobs/profile-menu";
import styles from "@client/app/app/nicejobs/overview-account.module.css";

type ProfileItem = { label: string; Icon: LucideIcon; value?: string } & (
  { section: string; panel: ReactNode } | { href: string }
);
export type ProfileGroup = { title: string; items: ProfileItem[] };

export function AccountOverview({ base, selection, name, email, timezone, participantId, status, groups,
  termsHref, privacyHref, summary }: {
  base: string; selection?: string | string[]; name: string; email: string; timezone: string; participantId?: string;
  summary?: ReactNode; status: string; groups: ProfileGroup[]; termsHref: string; privacyHref: string;
}) {
  const sections = groups.flatMap(group => group.items).filter(item => "section" in item);
  const selected = sections.find(item => item.section === selection) ?? sections[0];
  return <div className={styles.account}>
    <header className={styles.identity}>
      <span className={styles.avatar} aria-hidden="true">{participantInitials(name)}</span>
      <div className={styles.identityText}>
        <h1>{name}</h1>
        <p>{email}</p>
      </div>
      <span className={styles.status}>{status}</span>
      <dl className={styles.metadata}>
        <div><dt><Clock3 size={14} aria-hidden="true"/><span className="sr-only">Timezone</span></dt><dd>{timezone}</dd></div>
        {participantId && <div><dt><Fingerprint size={14} aria-hidden="true"/>Participant ID</dt><dd>{participantId}</dd></div>}
      </dl>
    </header>
    {summary}
    <div className={styles.columns} key={selected.section}>
      <ProfileMenu current={selected.label}>
        <nav aria-label="Profile navigation" className={styles.directory}>
          {groups.map(group => <section key={group.title} className={styles.settingsGroup}>
            <h2>{group.title}</h2>
            <ul>{group.items.map(item => {
              const Icon = item.Icon;
              const internal = "section" in item;
              const href = internal ? base + "?" + new URLSearchParams({ view: "worker-profile", section: item.section }) : item.href;
              return <li key={href}><Link href={href} prefetch={false} className={styles.item}
                aria-current={internal && selected.section === item.section ? "page" : undefined}>
                <Icon size={17} aria-hidden="true"/><span>{item.label}</span>
                {item.value && <small>{item.value}</small>}<ChevronRight size={14} aria-hidden="true"/>
              </Link></li>;
            })}</ul>
          </section>)}
        </nav>
        <footer className={styles.menuFooter}>
          <nav className={styles.legal} aria-label="Legal and privacy"><Link href={termsHref}>Terms</Link><Link href={privacyHref}>Privacy policy</Link></nav>
        </footer>
      </ProfileMenu>
      <div className={styles.content} id="profile-preference" tabIndex={-1}>
        {selected.panel}
      </div>
    </div>
  </div>;
}
