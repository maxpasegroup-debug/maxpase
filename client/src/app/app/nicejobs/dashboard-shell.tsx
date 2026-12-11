"use client";

import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent } from "@client/components/ui/primitives";
import { DashboardHeaderSkeleton, ProfileSkeleton } from "@client/components/ui/loading-skeleton";
import { overviewGroups, overviewLinks, overviewSection, type OverviewView } from "@client/lib/overview-navigation";
import {
  BookOpen, BriefcaseBusiness, CalendarCheck, ChartNoAxesCombined, Target,
  ChevronRight, ClipboardList, FolderOpen, Flag, Menu, Route, UserRound, UsersRound, Wallet, X, type LucideIcon
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { DashboardHeaderTools, type NotificationPreview } from "./dashboard-header-tools";
import styles from "./dashboard-sidebar.module.css";

const icons: Record<OverviewView, LucideIcon> = {
  home: CalendarCheck, "journey-map": Route, missions: ClipboardList,
  "training-resources": BookOpen, "opportunity-details": Flag, opportunities: BriefcaseBusiness,
  "admission-tracker": UsersRound, "earnings-overview": Wallet, "share-resources": FolderOpen,
  "progress-30": ChartNoAxesCombined, "worker-profile": UserRound, vision: Target,
};

const detailLabels: Record<string, string> = {
  "level-details": "Level details", "mission-details": "Mission details", "my-applications": "Applications",
  "opportunity-agreement": "Agreement", apply: "Application", "job-space": "My assignment",
  "worker-resources": "Work resources", "worker-messages": "My messages",
  "knowledge-detail": "Content details", "practice-room": "Practice", "monthly-review": "Monthly review",
  "worker-statement": "Statement", "worker-wallet": "Wallet", "worker-payouts": "Payouts",
  "worker-help": "Help", notifications: "Notifications", "lead-detail": "Enquiry",
};

export function DashboardShell({ language, base, homeHref, view, name, email, notifications, children, exitDemo }: {
  language?: string; base: string; homeHref: string; view: string; name: string; email: string;
  notifications: NotificationPreview; children: ReactNode; exitDemo?: (form: FormData) => Promise<void>;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openingProfile, startProfileNavigation] = useTransition();
  useEffect(() => {
    if (!drawerOpen) return;
    const mobile = window.matchMedia("(max-width: 900px)");
    const closeOnDesktop = () => { if (!mobile.matches) setDrawerOpen(false); };
    closeOnDesktop();
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, [drawerOpen]);
  const router = useRouter();
  const today = view === "home" || view === "overview";
  const current = overviewSection(view);
  const parent = current === "opportunity-details" ? "opportunities" : current;
  const parentLabel = overviewLinks.find(link => link.key === parent)?.label;
  const currentLabel = overviewLinks.find(link => link.key === current)?.label ?? (view === "search" ? "Search" : "Workspace");
  const showProfileSkeleton = openingProfile && view !== "worker-profile";
  const openProfile = () => startProfileNavigation(() => router.push(base + "?view=worker-profile"));

  const brand = <Link href={homeHref} prefetch={false} className={styles.brand} aria-label="NICEJOBS home">
    <span aria-hidden="true">N</span><strong>NICEJOBS<small>Career Hub by AIRA Skill City</small></strong>
  </Link>;
  const navigation = <nav className={styles.nav} aria-label="Dashboard pages">
    {overviewGroups.map(group => <div className={styles.group} key={group.title}>
      <span className={styles.groupTitle}>{group.title}</span>
      {group.links.filter(link => link.key !== "opportunity-details").map(({ key, label }) => {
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
      {showProfileSkeleton ? <DashboardHeaderSkeleton /> : <header className={styles.topbar}>
        <div className={styles.location}>
          <Button type="button" isIconOnly variant="light" className={styles.menu} aria-label="Open dashboard menu"
            aria-expanded={drawerOpen} aria-haspopup="dialog" onPress={() => setDrawerOpen(true)}><Menu size={21} /></Button>
          {brand}
          {!today && (parent && parent !== view ? <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href={base + "?view=" + parent}>{parentLabel}</Link><ChevronRight size={14} aria-hidden="true"/>
            <span aria-current="page">{view === "opportunity-details" ? currentLabel : detailLabels[view] ?? "Details"}</span>
          </nav> : <span>{currentLabel}</span>)}
        </div>
        <DashboardHeaderTools base={base} name={name} email={email} language={language} notifications={notifications} openProfile={openProfile} exitDemo={exitDemo} />
      </header>}
    </div>
    <nav aria-label="Quick navigation" className={styles.quickNav}>
      {overviewGroups[0].links.map(({ key }, index) => {
        const Icon = icons[key];
        return <Link key={key} href={base + "?view=" + key} aria-current={parent === key ? (view === key || view === "overview" ? "page" : "location") : undefined}>
          <Icon size={19} aria-hidden="true"/>{["Today", "Journey", "Missions", "Earnings", "Profile"][index]}
        </Link>;
      })}
    </nav>
    <main id="nicejobs-main" className={styles.content} tabIndex={-1}>{showProfileSkeleton ? <ProfileSkeleton /> : children}</main>
    <Drawer placement="left" isOpen={drawerOpen} onOpenChange={setDrawerOpen} hideCloseButton>
      <DrawerContent aria-label="Dashboard navigation" className={styles.drawer}>
        <div className={styles.drawerHead}>{brand}<Button type="button" isIconOnly variant="light" className={styles.close}
          aria-label="Close dashboard menu" onPress={() => setDrawerOpen(false)}><X size={20}/></Button></div>
        {navigation}
      </DrawerContent>
    </Drawer>
  </div>;
}
