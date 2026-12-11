import { participantInitials } from "@client/lib/participant-language";
import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, Clock3, Fingerprint, Pencil, type LucideIcon } from "lucide-react";
import { Avatar, Card, CardBody, Chip } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import styles from "@client/app/app/nicejobs/overview-account.module.css";
import { PlanningHeading } from "./planning-summary";

type SettingsGroup = {
  title: string;
  items: { label: string; href: string; Icon: LucideIcon; value?: string; disclosure?: { id: string; panel?: ReactNode } }[];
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
    <PlanningHeading title="Account overview" context="Manage your personal details, earning target and account settings."/>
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
            <ul>{items.map(({ label, href, Icon, value, disclosure }) => <li key={label}
              id={disclosure?.panel ? "profile-preference" : undefined} tabIndex={disclosure?.panel ? -1 : undefined}>
              <Link id={disclosure?.id} href={href} prefetch={false} className={styles.item}
                aria-expanded={disclosure ? Boolean(disclosure.panel) : undefined}
                aria-controls={disclosure?.panel ? disclosure.id + "-panel" : undefined}>
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {value && <small>{value}</small>}
                {disclosure?.panel ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              </Link>
              {disclosure?.panel && <div id={disclosure.id + "-panel"} role="region" aria-labelledby={disclosure.id}
                className={styles.inlinePanel}>{disclosure.panel}</div>}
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
