import { participantInitials } from "@client/lib/participant-language";
import type { ReactNode } from "react";
import { ChevronRight, Clock3, Fingerprint, Pencil, type LucideIcon } from "lucide-react";
import { Avatar, Card, CardBody, Chip } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import styles from "@client/app/app/nicejobs/overview-account.module.css";
import overview from "@client/app/app/nicejobs/overview.module.css";

type SettingsGroup = {
  title: string;
  items: { label: string; href: string; Icon: LucideIcon; value?: string }[];
};

type AccountOverviewProps = {
  name: string;
  email: string;
  timezone: string;
  participantId?: string;
  status?: string;
  editHref: string;
  groups: SettingsGroup[];
  termsHref: string;
  privacyHref: string;
  editor?: ReactNode;
  signOut?: ReactNode;
  children: ReactNode;
};

export function AccountOverview({
  name, email, timezone, participantId, status, editHref, groups,
  termsHref, privacyHref, editor, signOut, children,
}: AccountOverviewProps) {
  return <div className={styles.account}>
    <h1 className={overview.heading}>Account overview</h1>
    <Card as="section" shadow="none" aria-labelledby="account-name" className={styles.identity}>
      <CardBody className={styles.identityBody}>
        <Avatar name={name} aria-hidden="true" fallback={participantInitials(name)} className={styles.avatar} />
        <div className={styles.nameRow}>
          <h2 id="account-name">{name}</h2>
          {status && <Chip size="sm" variant="flat" className={styles.status}>{status}</Chip>}
        </div>
        <p className={styles.email}>{email}</p>
        <dl className={styles.metadata}>
          <div><dt><Clock3 aria-hidden="true" size={14} /><span className="sr-only">Timezone</span></dt><dd>{timezone}</dd></div>
          {participantId && <div><dt><Fingerprint aria-hidden="true" size={14} />Participant ID</dt><dd>{participantId}</dd></div>}
        </dl>
        <LinkButton href={editHref} prefetch={false} variant="bordered" className={styles.edit}
          startContent={<Pencil size={15} aria-hidden="true" />}>Edit personal details</LinkButton>
      </CardBody>
      <nav className={styles.shortcuts} aria-label="On this page">
        <Link href="#about-you-profile-title">About you</Link>
        <Link href="#nicejobs-monthly-target">Monthly target</Link>
        <Link href="#account-settings" aria-label="Account settings">Settings</Link>
      </nav>
    </Card>
    {editor}
    <div className={styles.columns}>
      <div className={styles.content} id="personal-details">{children}</div>
      <aside className={styles.sidebar} aria-labelledby="account-settings">
        <nav className={styles.directory} aria-labelledby="account-settings">
          <h2 id="account-settings" tabIndex={-1}>Account settings</h2>
          {groups.map(({ title, items }) => <section key={title} className={styles.settingsGroup}>
            <h3>{title}</h3>
            <ul>{items.map(({ label, href, Icon, value }) => <li key={label}>
              <Link href={href} prefetch={false} className={styles.item}>
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {value && <small>{value}</small>}
                <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </li>)}</ul>
          </section>)}
          {signOut && <div className={styles.signOut}>{signOut}</div>}
        </nav>
        <nav className={styles.legal} aria-label="Legal and privacy">
          <Link href={termsHref}>Terms</Link><Link href={privacyHref}>Privacy policy</Link>
        </nav>
      </aside>
    </div>
  </div>;
}
