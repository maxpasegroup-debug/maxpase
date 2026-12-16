"use client";

import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent } from "@client/components/ui/primitives";
import { overviewDetail, overviewLinks, overviewSection, primaryLinks, secondaryGroups, type OverviewView } from "@client/lib/overview-navigation";
import {
  BookOpen, BriefcaseBusiness, CalendarCheck, ChartNoAxesCombined, Target,
  ChevronRight, ClipboardList, FolderOpen, Menu, Route, UserRound, UsersRound, Wallet, X, type LucideIcon
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { DashboardHeaderTools, type NotificationPreview } from "./dashboard-header-tools";
import styles from "./dashboard-sidebar.module.css";

const icons: Record<OverviewView, LucideIcon> = {
  home: CalendarCheck, "journey-map": Route, missions: ClipboardList,
  "training-resources": BookOpen, opportunities: BriefcaseBusiness,
  "admission-tracker": UsersRound, "earnings-overview": Wallet, "share-resources": FolderOpen,
  "progress-30": ChartNoAxesCombined, "worker-profile": UserRound, vision: Target,
};

export function DashboardShell({ language, base, homeHref, view, name, email, notifications, children, exitDemo }: {
  language?: string; base: string; homeHref: string; view: string; name: string; email: string;
  notifications: NotificationPreview; children: ReactNode; exitDemo?: (form: FormData) => Promise<void>;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!drawerOpen) return;
    const mobile = window.matchMedia("(max-width: 900px)");
    const closeOnDesktop = () => { if (!mobile.matches) setDrawerOpen(false); };
    closeOnDesktop();
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, [drawerOpen]);
  const today = view === "home" || view === "overview";
  const parent = overviewSection(view);
  const parentLabel = overviewLinks.find(link => link.key === parent)?.label;
  const detail = overviewDetail(view);

  const brand = <Link href={homeHref} prefetch={false} className={styles.brand} aria-label="NICEJOBS home">
    <NiceJobsLogo themed symbolOnly className={styles.compactLogo} />
    <NiceJobsLogo themed className={styles.fullLogo} />
    <small>Career Hub by AIRA Skill City</small>
  </Link>;
  const quickLinks = primaryLinks.map(({ key, shortLabel }) => {
    const Icon = icons[key];
    return <Link key={key} href={base + "?view=" + key} onClick={() => setDrawerOpen(false)}
      aria-current={parent === key ? (view === key || view === "overview" ? "page" : "location") : undefined}>
      <Icon size={19} aria-hidden="true"/>{shortLabel}
    </Link>;
  });
  const navigation = <nav className={styles.nav} aria-label="Dashboard pages">
    {secondaryGroups.map(group => <div className={styles.group} key={group.title}>
      <span className={styles.groupTitle}>{group.title}</span>
      {group.links.map(({ key, label }) => {
        const Icon = icons[key];
        return <Link key={key} href={base + "?view=" + key} prefetch={false} className={styles.navItem}
          onClick={() => setDrawerOpen(false)} aria-current={parent === key ? (view === key || view === "overview" ? "page" : "location") : undefined}>
          <Icon size={17} strokeWidth={1.7} aria-hidden="true" />{label}
        </Link>;
      })}
    </div>)}
  </nav>;

  return <div className={`nj-dashboard nj-dashboard-unified ${styles.shell}`} data-today={today || undefined}>
    <Anchor className="nj-dashboard-skip" href="#nicejobs-main">Skip to content</Anchor>
    <div className={styles.masthead}>
      <header className={styles.topbar}>
        <div className={styles.location}>
          <Button type="button" isIconOnly variant="light" className={styles.menu} aria-label="Open dashboard menu"
            aria-expanded={drawerOpen} aria-haspopup="dialog" onPress={() => setDrawerOpen(true)}><Menu size={21} /></Button>
          {brand}
          {!today && (detail ? <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href={base + "?view=" + parent}>{parentLabel}</Link><ChevronRight size={14} aria-hidden="true"/>
            <span aria-current="page">{detail[1]}</span>
          </nav> : <span>{parentLabel ?? (view === "search" ? "Search" : "Workspace")}</span>)}
        </div>
        <DashboardHeaderTools base={base} view={view} name={name} email={email} language={language} notifications={notifications} exitDemo={exitDemo} />
      </header>
    </div>
    <nav aria-label="Quick navigation" className={styles.quickNav}>
      {quickLinks}
    </nav>
    <main id="nicejobs-main" className={styles.content} tabIndex={-1}>{children}</main>
    <Drawer placement="left" isOpen={drawerOpen} onOpenChange={setDrawerOpen} hideCloseButton>
      <DrawerContent aria-label="Dashboard navigation" className={styles.drawer}>
        <div className={styles.drawerHead}>{brand}<Button type="button" isIconOnly variant="light" className={styles.close}
          aria-label="Close dashboard menu" onPress={() => setDrawerOpen(false)}><X size={20}/></Button></div>
        <nav className={styles.drawerQuickNav} aria-label="Quick navigation">{quickLinks}</nav>
        {navigation}
      </DrawerContent>
    </Drawer>
  </div>;
}
