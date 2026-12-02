"use client";

import { useWorkspaceAppearanceControls } from "@client/components/ui/appearance";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bell, BookOpen, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronDown, ClipboardCheck, Folders, LayoutGrid, Menu, Moon, PanelLeftClose, Sun, UsersRound, Wallet, X } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent } from "@client/components/ui/primitives";
import { niceJobsControlGroup, niceJobsControlHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { DirectorAccountMenu, DirectorHelp, DirectorWorkspaceMenu } from "./director-workspace-menu";
import shell from "./director-shell.module.css";

type Group = { key: string; label: string; entries: { view: string; label: string }[] };
type Props = {
  homeHref: string; base: string; accountName?: string; accountEmail?: string; accountRole?: string; company: string; division: string;
  groups: Group[]; activeView: string; query: Record<string, string | string[] | undefined>; children: ReactNode;
};

const icons: Record<string, typeof Building2> = {
  office: LayoutGrid, companies: Building2, programmes: BookOpen, resources: Folders, opportunities: BriefcaseBusiness,
  incentives: Wallet, participants: UsersRound, admissions: ClipboardCheck, reports: ChartNoAxesCombined,
};
const compactWidth = "(max-width: 56rem)";
const themePreference = "nicejobs.admin.theme";
const sidebarPreference = "nicejobs.admin.sidebar";

function Brand({ href }: { href: string }) {
  return <Link className={shell.brand} href={href} aria-label="NICEJOBS home">
    <span className={shell.mark} aria-hidden="true"><i/><i/><i/></span><span>NiceJobs</span>
  </Link>;
}

export function DirectorWorkspaceShell({ children, groups, activeView, base, homeHref, accountName = "Account", accountEmail, accountRole, company, division, query }: Props) {
  useWorkspaceAppearanceControls();
  const [dark, setDark] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const sidebarId = useId(), drawerId = useId();
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const activeGroup = niceJobsControlGroup(activeView);
  const selectedView = niceJobsSidebarView(activeView);
  const currentLocation = selectedView === activeView ? "page" : "location";
  const items = groups.map(group => ({ ...group, label: group.key === "office" ? "Dashboard" : group.label,
    entries: group.entries.map(entry => ({ ...entry, href: niceJobsControlHref(base, entry.view, query) })) }));
  const entries = items.flatMap(group => group.entries);
  const notifications = entries.find(entry => entry.view === "admin-notifications");
  const registry = entries.find(entry => entry.view === "founder-companies");

  useEffect(() => {
    try {
      setDark(localStorage.getItem(themePreference) === "dark");
      setCollapsed(localStorage.getItem(sidebarPreference) === "collapsed");
    } catch { /* The controls still work without browser storage. */ }
    const compact = matchMedia(compactWidth);
    const closeOnDesktop = () => { if (!compact.matches) setDrawer(false); };
    compact.addEventListener("change", closeOnDesktop);
    return () => compact.removeEventListener("change", closeOnDesktop);
  }, []);

  function changePreference(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
  }
  function changeDrawer(open: boolean) {
    setDrawer(open);
    if (!open && matchMedia(compactWidth).matches) mobileTrigger.current?.focus();
  }
  const theme = dark ? "dark" : "light";
  function navigation(mobile: boolean) {
    const onNavigate = mobile ? () => changeDrawer(false) : undefined;
    return <>
      <div className={shell.brandRow}><Brand href={homeHref}/>{mobile && <Button isIconOnly variant="light" className={shell.iconButton}
        aria-label="Close sidebar" onPress={() => changeDrawer(false)}><X size={19} aria-hidden="true"/></Button>}</div>
      <nav className={shell.navigation} aria-label="Admin workspaces">
        <span className={shell.navLabel}>Menu</span>
        {items.map(group => {
          const Icon = icons[group.key] ?? Folders;
          const label = <><Icon size={19} aria-hidden="true"/><span>{group.label}</span></>;
          const isCurrent = group.key === activeGroup;
          const [first] = group.entries;
          if (!first) return null;
          return <div key={group.key} data-current={isCurrent ? "" : undefined}>
            {group.entries.length === 1 ? <Link className={shell.navRow} href={first.href} prefetch={false}
              aria-current={first.view === selectedView ? currentLocation : undefined}
              title={first.label} onNavigate={onNavigate}>{label}</Link> :
            <details key={isCurrent ? activeView : group.key} open={isCurrent}>
              <summary className={shell.navRow}>{label}<ChevronDown size={16} aria-hidden="true"/></summary>
              <div className={shell.navEntries}>
                {group.entries.map(entry => <Link key={entry.view} href={entry.href} prefetch={false}
                  aria-current={entry.view === selectedView ? currentLocation : undefined} onNavigate={onNavigate}>{entry.label}</Link>)}
              </div>
            </details>}
          </div>;
        })}
      </nav>
      <div className={shell.asideFoot}>
        <DirectorHelp theme={theme}/>
        <div className={shell.company}><span className={shell.companyIcon}><Building2 size={18} aria-hidden="true"/></span>
          <span><strong>{company}</strong><small>{division}</small></span></div>
      </div>
    </>;
  }

  return <div className={`nj-director-shell ${theme} ${shell.shell}`} data-admin-theme={theme} data-collapsed={collapsed ? "" : undefined}>
    <Anchor className="nj-boss-skip" href="#nicejobs-control-content">Skip to workspace</Anchor>
    <aside className={shell.sidebar} id={sidebarId}>{navigation(false)}</aside>
    <div className={shell.app}>
      <header className={shell.topbar}>
        <div className={shell.topStart}>
          <Button isIconOnly type="button" variant="light" className={`${shell.toggle} ${shell.desktopToggle}`} aria-controls={sidebarId}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
            onPress={() => { setCollapsed(!collapsed); changePreference(sidebarPreference, collapsed ? "expanded" : "collapsed"); }}>
            {collapsed ? <Menu size={18} aria-hidden="true"/> : <PanelLeftClose size={18} aria-hidden="true"/>}
          </Button>
          <Button isIconOnly variant="light" ref={mobileTrigger} className={`${shell.toggle} ${shell.mobileToggle}`} aria-label="Open sidebar"
            aria-haspopup="dialog" aria-controls={drawer ? drawerId : undefined} aria-expanded={drawer} onPress={() => changeDrawer(true)}><Menu size={20} aria-hidden="true"/></Button>
          <div className={shell.mobileBrand}><Brand href={homeHref}/></div>
          <DirectorWorkspaceMenu groups={items} activeView={activeView} theme={theme}/>
        </div>
        <div className={shell.topActions}>
          <Button isIconOnly type="button" variant="light" className={shell.iconButton} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
            onPress={() => { setDark(!dark); changePreference(themePreference, dark ? "light" : "dark"); }}>
            {dark ? <Sun size={19} aria-hidden="true"/> : <Moon size={19} aria-hidden="true"/>}
          </Button>
          {notifications && <Link className={shell.iconButton} href={notifications.href} aria-current={activeView === notifications.view ? "page" : undefined}
            aria-label="My notifications"><Bell size={19} aria-hidden="true"/></Link>}
          <DirectorAccountMenu theme={theme} name={accountName} email={accountEmail} role={accountRole} company={company} division={division}
            companyHref={registry?.href} notificationsHref={notifications?.href} logout={portalLogoutAction}/>
        </div>
      </header>
      <main className={shell.main}>{children}</main>
    </div>
    <Drawer placement="left" isOpen={drawer} onOpenChange={changeDrawer} hideCloseButton>
      <DrawerContent id={drawerId} aria-label="Admin navigation" className={`${theme} ${shell.drawer}`}>{navigation(true)}</DrawerContent>
    </Drawer>
  </div>;
}
