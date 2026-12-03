"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bell, BookOpen, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardCheck, Folders, LayoutDashboard, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search,
  ShieldCheck, Sun, UsersRound, Wallet, X,
} from "lucide-react";
import { useWorkspaceAppearanceControls } from "@client/components/ui/appearance";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import { niceJobsControlGroup, niceJobsControlHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { DirectorAccountMenu, DirectorHelp, DirectorWorkspaceMenu } from "./director-workspace-menu";
import shell from "./director-shell.module.css";

type Entry = { view: string; label: string };
type Group = { key: string; label: string; entries: Entry[] };
type Props = {
  homeHref: string; base: string; accountName?: string; accountEmail?: string; accountRole?: string; company: string; division: string;
  groups: Group[]; activeView: string; query: Record<string, string | string[] | undefined>; children: ReactNode; hasUnreadNotifications?: boolean;
};
type Destination = Entry & { href: string };
type Theme = "light" | "dark";

const icons: Record<string, typeof Building2> = {
  office: LayoutDashboard, companies: Building2, programmes: BookOpen, resources: Folders, opportunities: BriefcaseBusiness,
  incentives: Wallet, participants: UsersRound, admissions: ClipboardCheck, reports: ChartNoAxesCombined,
  "office-admin": LayoutDashboard, "admin-search": Search, "admin-notifications": Bell, "staff-access": ShieldCheck,
};
const mobileWidth = "(max-width: 46rem)";
const themePreference = "nicejobs.admin.theme";
const sidebarPreference = "nicejobs.admin.sidebar";

function Brand({ href }: { href: string }) {
  return <Link className={shell.brand} href={href} aria-label="NICEJOBS home" title="Nice Jobs home">
    <span className={shell.mark} aria-hidden="true">N</span>
    <span className={shell.brandText}><strong>Nice Jobs</strong><small>Admin console</small></span>
  </Link>;
}

function RailGroup({ label, entries, Icon, selectedView, currentLocation, theme }: {
  label: string; entries: Destination[]; Icon: typeof Building2; selectedView: string; currentLocation: "page" | "location"; theme: Theme;
}) {
  const [open, setOpen] = useState(false);
  return <><Popover isOpen={open} onOpenChange={setOpen} placement="right-start" offset={12}>
    <PopoverTrigger>
      <Button type="button" variant="light" isIconOnly className={shell.navRow} aria-label={label}>
        <Icon size={18} aria-hidden="true"/>
      </Button>
    </PopoverTrigger>
    <PopoverContent aria-label={label} className={`${theme} ${shell.menuPanel} ${shell.railMenu}`}>
      <nav aria-label={label}><h2>{label}</h2>
        {entries.map(entry => <Link key={entry.view} href={entry.href} prefetch={false}
          aria-current={entry.view === selectedView ? currentLocation : undefined}
          onNavigate={() => setOpen(false)}>{entry.label}</Link>)}
      </nav>
    </PopoverContent>
  </Popover><span className={shell.railLabel} aria-hidden="true">{label}</span></>;
}

export function DirectorWorkspaceShell({ children, groups, activeView, base, homeHref, accountName = "Account", accountEmail, accountRole, company, division, query, hasUnreadNotifications }: Props) {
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
  const office = items.find(group => group.key === "office")?.entries ?? [];
  const operations = items.filter(group => group.key !== "office" && group.entries.length);
  const currentEntry = entries.find(entry => entry.view === selectedView);
  const overview = entries.find(entry => entry.view === "office-admin");
  const notifications = entries.find(entry => entry.view === "admin-notifications");
  const registry = entries.find(entry => entry.view === "founder-companies");
  const theme: Theme = dark ? "dark" : "light";
  useWorkspaceAppearanceControls(theme);

  useEffect(() => {
    try {
      setDark(localStorage.getItem(themePreference) === "dark");
      setCollapsed(localStorage.getItem(sidebarPreference) === "collapsed");
    } catch { /* The default navigation works without storage. */ }
    const mobile = matchMedia(mobileWidth);
    const closeOnDesktop = () => { if (!mobile.matches) setDrawer(false); };
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);

  function changePreference(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* The controls still work without browser storage. */ }
  }
  function changeDrawer(open: boolean) {
    setDrawer(open);
    if (!open && matchMedia(mobileWidth).matches) mobileTrigger.current?.focus();
  }
  function changeTheme() {
    setDark(!dark);
    changePreference(themePreference, dark ? "light" : "dark");
  }
  function themeButton() {
    const label = dark ? "Switch to light theme" : "Switch to dark theme";
    return <Button isIconOnly type="button" variant="light" className={shell.iconButton} aria-label={label} title={label} onPress={changeTheme}>
      {dark ? <Sun size={18} aria-hidden="true"/> : <Moon size={18} aria-hidden="true"/>}
    </Button>;
  }
  function navigation(mobile: boolean) {
    const rail = collapsed && !mobile;
    const onNavigate = mobile ? () => changeDrawer(false) : undefined;
    function directLink(entry: Destination, label: string, Icon: typeof Building2) {
      return <><Link className={shell.navRow} href={entry.href} prefetch={false} aria-label={rail ? label : undefined}
        aria-current={entry.view === selectedView ? currentLocation : undefined} onNavigate={onNavigate}>
        <Icon size={18} aria-hidden="true"/>{!rail && <span>{label}</span>}
      </Link>{rail && <span className={shell.railLabel} aria-hidden="true">{label}</span>}</>;
    }
    return <>
      <div className={shell.brandRow}><Brand href={homeHref}/>
        {mobile && <Button isIconOnly variant="light" className={shell.iconButton} aria-label="Close sidebar" onPress={() => changeDrawer(false)}>
          <X size={19} aria-hidden="true"/></Button>}
      </div>
      <nav className={shell.navigation} aria-label="Admin workspaces" data-rail={rail || undefined}>
        {office.length > 0 && <div className={shell.navGroup}>
          <h2 className={shell.navLabel}>Workspace</h2>
          {office.map(entry => <div key={entry.view}>{directLink(entry, entry.label, icons[entry.view] ?? LayoutDashboard)}</div>)}
        </div>}
        {operations.length > 0 && <div className={shell.navGroup}>
          <h2 className={shell.navLabel}>Management</h2>
          {operations.map(group => {
            const Icon = icons[group.key] ?? Folders;
            const isCurrent = group.key === activeGroup;
            const [first] = group.entries;
            return <div key={group.key} data-current={isCurrent || undefined}>
              {group.entries.length === 1 ? directLink(first, group.label, Icon)
                : rail ? <RailGroup label={group.label} entries={group.entries} Icon={Icon} selectedView={selectedView} currentLocation={currentLocation} theme={theme}/>
                : <details key={isCurrent ? activeView : group.key} open={isCurrent}>
                  <summary className={shell.navRow}><Icon size={18} aria-hidden="true"/><span>{group.label}</span><ChevronDown size={14} aria-hidden="true"/></summary>
                  <div className={shell.navEntries}>
                    {group.entries.map(entry => <Link key={entry.view} href={entry.href} prefetch={false}
                      aria-current={entry.view === selectedView ? currentLocation : undefined} onNavigate={onNavigate}>{entry.label}</Link>)}
                  </div>
                </details>}
            </div>;
          })}
        </div>}
      </nav>
      {mobile && <div className={shell.drawerTools}><DirectorHelp theme={theme}/>{themeButton()}</div>}
    </>;
  }

  return <div className={`nj-director-shell ${theme} ${shell.shell}`} data-admin-theme={theme} data-collapsed={collapsed || undefined}>
    <Anchor className="nj-boss-skip" href="#nicejobs-control-content">Skip to workspace</Anchor>
    <aside className={shell.sidebar} id={sidebarId}>{navigation(false)}</aside>
    <div className={shell.app}>
      <header className={shell.topbar}>
        <div className={shell.topStart}>
          <Button isIconOnly type="button" variant="light" className={`${shell.iconButton} ${shell.desktopToggle}`} aria-controls={sidebarId}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
            onPress={() => { setCollapsed(!collapsed); changePreference(sidebarPreference, collapsed ? "expanded" : "collapsed"); }}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true"/> : <PanelLeftClose size={18} aria-hidden="true"/>}
          </Button>
          <Button isIconOnly variant="light" ref={mobileTrigger} className={`${shell.iconButton} ${shell.mobileToggle}`} aria-label="Open sidebar"
            aria-haspopup="dialog" aria-controls={drawer ? drawerId : undefined} aria-expanded={drawer} onPress={() => changeDrawer(true)}><Menu size={20} aria-hidden="true"/></Button>
          <nav className={shell.crumb} aria-label="Breadcrumb">
            {overview && activeView !== overview.view ? <Link className={shell.crumbRoot} href={overview.href} prefetch={false}>Admin</Link> : <span className={shell.crumbRoot}>Admin</span>}
            <ChevronRight size={13} aria-hidden="true"/>
            {currentEntry && currentLocation === "location" ? <>
              <Link className={shell.crumbParent} href={currentEntry.href} prefetch={false}>{currentEntry.label}</Link>
              <ChevronRight size={13} aria-hidden="true"/><span aria-current="page">Record details</span>
            </> : <span aria-current="page">{currentEntry?.label ?? "Workspace"}</span>}
          </nav>
        </div>
        <div className={shell.topActions}>
          <DirectorWorkspaceMenu groups={items} activeView={activeView} theme={theme}/>
          <div className={shell.headerTools}><DirectorHelp theme={theme}/>{themeButton()}</div>
          {notifications && <Link className={shell.iconButton} href={notifications.href} aria-current={activeView === notifications.view ? "page" : undefined}
            title={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}
            aria-label={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}>
            <Bell size={19} aria-hidden="true"/>{hasUnreadNotifications && <span className={shell.unread} aria-hidden="true"/>}
          </Link>}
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
