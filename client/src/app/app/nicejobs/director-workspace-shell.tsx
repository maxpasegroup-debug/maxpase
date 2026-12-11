"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bell, BookOpen, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardCheck, Folders, LayoutDashboard, Menu, Moon, Search,
  ShieldCheck, Star, Sun, UsersRound, Wallet, X,
} from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import { niceJobsControlGroup, niceJobsControlHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { DirectorAccountMenu, DirectorHelp, DirectorWorkspaceLink, DirectorWorkspaceMenu } from "./director-workspace-menu";
import { useViewMotion } from "@client/components/ui/view-motion";
import { useAdminTheme } from "./admin-theme";
import shell from "./director-shell.module.css";

type Entry = { view: string; label: string };
type Group = { key: string; label: string; entries: Entry[] };
type Props = {
  homeHref: string; base: string; accountName?: string; accountEmail?: string; accountRole?: string; company: string; division: string;
  groups: Group[]; activeView: string; preferenceScope?: string; query: Record<string, string | string[] | undefined>; children: ReactNode; hasUnreadNotifications?: boolean;
};
type Destination = Entry & { href: string };
type Theme = "light" | "dark";

const icons: Record<string, typeof Building2> = {
  office: LayoutDashboard, companies: Building2, programmes: BookOpen, resources: Folders, opportunities: BriefcaseBusiness,
  incentives: Wallet, participants: UsersRound, admissions: ClipboardCheck, reports: ChartNoAxesCombined,
  "admin-reports": ChartNoAxesCombined, "registration-review": UsersRound, "office-admin": LayoutDashboard, "admin-search": Search, "admin-notifications": Bell, "staff-access": ShieldCheck,
};
const dailyViews = ["office-admin", "registration-review", "admissions", "admin-reports"];
const operationGroups = ["participants", "admissions", "opportunities", "incentives", "reports"];
const mobileWidth = "(max-width: 56rem)";
const sidebarPreference = "nicejobs.admin.sidebar";

function Brand({ href }: { href: string }) {
  return <Link className={shell.brand} href={href} aria-label="NICEJOBS home" title="Nice Jobs home">
    <span className={shell.mark} aria-hidden="true">N</span>
    <span className={shell.brandText}><strong>NICEJOBS</strong><small>Admin console</small></span>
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
        {entries.map(entry => <DirectorWorkspaceLink key={entry.view} entry={entry}
          aria-current={entry.view === selectedView ? currentLocation : undefined}
          onNavigate={() => setOpen(false)}>{entry.label}</DirectorWorkspaceLink>)}
      </nav>
    </PopoverContent>
  </Popover><span className={shell.railLabel} aria-hidden="true">{label}</span></>;
}

export function DirectorWorkspaceShell({ children, groups, activeView, base, homeHref, accountName = "Account", accountEmail, accountRole, company, division, preferenceScope, query, hasUnreadNotifications }: Props) {
  const { theme, toggle: changeTheme } = useAdminTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const sidebarId = useId(), drawerId = useId();
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const contentRef = useViewMotion<HTMLElement>(JSON.stringify([activeView, query]));
  const activeGroup = niceJobsControlGroup(activeView);
  const selectedView = niceJobsSidebarView(activeView);
  const currentLocation = selectedView === activeView ? "page" : "location";
  const items = groups.map(group => ({ ...group, label: group.key === "office" ? "Dashboard" : group.label,
    entries: group.entries.map(entry => ({ ...entry, href: niceJobsControlHref(base, entry.view, query) })) }));
  const entries = items.flatMap(group => group.entries);
  const storageKey = preferenceScope ? "nicejobs.admin.pins." + preferenceScope : "";
  const [saved, setSaved] = useState<{ key: string; views: string[] }>({ key: "", views: [] });
  const pinnedViews = saved.key === storageKey ? saved.views : [];
  const pinned = pinnedViews.flatMap(view => entries.filter(entry => entry.view === view));
  useEffect(() => {
    if (!storageKey) return;
    function restore() {
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        setSaved({ key: storageKey, views: Array.isArray(stored) ? stored.filter(view => typeof view === "string") : [] });
      } catch { setSaved({ key: storageKey, views: [] }); }
    }
    restore();
    function sync(event: StorageEvent) { if (!event.key || event.key === storageKey) restore(); }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storageKey]);
  const office = items.find(group => group.key === "office")?.entries ?? [];
  const daily = dailyViews.flatMap(view => entries.filter(entry => entry.view === view && !pinnedViews.includes(view)));
  const remaining = items.map(group => ({ ...group, entries: group.entries.filter(entry => !dailyViews.includes(entry.view) && !pinnedViews.includes(entry.view)) }))
    .filter(group => group.entries.length > 0 && group.key !== "office");
  const operations = operationGroups.flatMap(key => remaining.filter(group => group.key === key));
  const configuration = remaining.filter(group => !operationGroups.includes(group.key));
  const officeTools = office.filter(entry => !dailyViews.includes(entry.view) && !pinnedViews.includes(entry.view));
  const currentEntry = entries.find(entry => entry.view === selectedView);
  const isPinned = currentEntry ? pinnedViews.includes(currentEntry.view) : false;
  function togglePin() {
    if (!currentEntry || !storageKey) return;
    const views = isPinned ? pinnedViews.filter(view => view !== currentEntry.view) : [...pinnedViews, currentEntry.view];
    setSaved({ key: storageKey, views });
    changePreference(storageKey, JSON.stringify(views));
  }
  const overview = entries.find(entry => entry.view === "office-admin");
  const notifications = entries.find(entry => entry.view === "admin-notifications");
  const registry = entries.find(entry => entry.view === "founder-companies");

  useEffect(() => {
    try {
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
  function themeButton() {
    const dark = theme === "dark";
    const label = dark ? "Switch to light theme" : "Switch to dark theme";
    return <Button isIconOnly type="button" variant="light" className={shell.iconButton} aria-label={label} title={label} onPress={changeTheme}>
      {dark ? <Sun size={18} aria-hidden="true"/> : <Moon size={18} aria-hidden="true"/>}
    </Button>;
  }
  function navigation(mobile: boolean) {
    const rail = collapsed && !mobile;
    const onNavigate = mobile ? () => changeDrawer(false) : undefined;
    function directLink(entry: Destination, label: string, Icon: typeof Building2) {
      return <><DirectorWorkspaceLink className={shell.navRow} entry={entry} aria-label={rail ? label : undefined}
        aria-current={entry.view === selectedView ? currentLocation : undefined} onNavigate={onNavigate}>
        <Icon size={18} aria-hidden="true"/>{!rail && <span>{label}</span>}
      </DirectorWorkspaceLink>{rail && <span className={shell.railLabel} aria-hidden="true">{label}</span>}</>;
    }
    return <>
      <div className={shell.brandRow}><Brand href={homeHref}/>
        {!mobile && <Button isIconOnly disableRipple type="button" variant="light" className={`${shell.iconButton} ${shell.desktopToggle}`} aria-controls={sidebarId}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
            onPress={() => { setCollapsed(!collapsed); changePreference(sidebarPreference, collapsed ? "expanded" : "collapsed"); }}>
            <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true"/>
          </Button>}
        {mobile && <Button isIconOnly variant="light" className={shell.iconButton} aria-label="Close sidebar" onPress={() => changeDrawer(false)}>
          <X size={19} aria-hidden="true"/></Button>}
      </div>
      <div className={shell.workspaceScope} data-rail={rail || undefined} title={rail ? company + " · " + division : undefined}>
        <span className={shell.orgIcon}><Building2 size={18} aria-hidden="true"/></span>
        <div className={rail ? "sr-only" : undefined}><strong>{company === "AIRA SKILL CITY PRIVATE LIMITED" ? "AIRA Skill City Private Limited" : company}</strong><small>{division}</small></div>
      </div>
      <nav className={shell.navigation} aria-label="Admin workspaces" data-rail={rail || undefined}>
        {daily.length > 0 && <div className={shell.navGroup}>
          <h2 className={shell.navLabel}>Daily work</h2>
          {daily.map(entry => <div key={entry.view}>{directLink(entry, entry.label, icons[entry.view] ?? LayoutDashboard)}</div>)}
        </div>}
        {pinned.length > 0 && <div className={shell.navGroup}>
          <h2 className={shell.navLabel}>Pinned pages</h2>
          {pinned.map(entry => <div key={entry.view}>{directLink(entry, entry.label, Star)}</div>)}
        </div>}
        {[{ title: "Operations", groups: operations }, { title: "Setup & content", groups: configuration }].map(section =>
          section.groups.length > 0 && <div key={section.title} className={shell.navGroup}>
          <h2 className={shell.navLabel}>{section.title}</h2>
          {section.groups.map(group => {
            const Icon = icons[group.key] ?? Folders;
            const isCurrent = group.key === activeGroup && group.entries.some(entry => entry.view === selectedView);
            const [first] = group.entries;
            return <div key={group.key} data-current={isCurrent || undefined}>
              {group.entries.length === 1 ? directLink(first, items.find(item => item.key === group.key)?.entries.length === 1 ? group.label : first.label, Icon)
                : rail ? <RailGroup label={group.label} entries={group.entries} Icon={Icon} selectedView={selectedView} currentLocation={currentLocation} theme={theme}/>
                : <details key={isCurrent ? activeView : group.key} open={isCurrent}>
                  <summary className={shell.navRow}><Icon size={18} aria-hidden="true"/><span>{group.label}</span><ChevronDown size={14} aria-hidden="true"/></summary>
                  <div className={shell.navEntries}>
                    {group.entries.map(entry => <DirectorWorkspaceLink key={entry.view} entry={entry}
                      aria-current={entry.view === selectedView ? currentLocation : undefined} onNavigate={onNavigate}>{entry.label}</DirectorWorkspaceLink>)}
                  </div>
                </details>}
            </div>;
          })}
        </div>)}
        {officeTools.length > 0 && <div className={shell.navGroup}>
          <h2 className={shell.navLabel}>Office tools</h2>
          {officeTools.map(entry => <div key={entry.view}>{directLink(entry, entry.label, icons[entry.view] ?? Folders)}</div>)}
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
          {currentEntry && storageKey && <Button isIconOnly type="button" variant="light" onPress={togglePin}
            className={`${shell.iconButton} ${shell.pinButton}`} aria-label={"Pin " + currentEntry.label + " to sidebar"} aria-pressed={isPinned}
            title={(isPinned ? "Unpin " : "Pin ") + currentEntry.label}><Star size={16} aria-hidden="true" fill={isPinned ? "currentColor" : "none"}/></Button>}
        </div>
        <div className={shell.topActions}>
          <DirectorWorkspaceMenu groups={items} activeView={activeView} theme={theme}/>
          <div className={shell.headerTools}><DirectorHelp theme={theme}/>{themeButton()}</div>
          {notifications && <Link className={shell.iconButton} href={notifications.href} aria-current={activeView === notifications.view ? "page" : undefined}
            title={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}
            aria-label={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}>
            <Bell size={19} aria-hidden="true"/>{hasUnreadNotifications && <span className={shell.unread} aria-hidden="true"/>}
          </Link>}
          <DirectorAccountMenu theme={theme} name={accountName} email={accountEmail} role={accountRole}
            company={company} division={division} companyHref={registry?.href} notificationsHref={notifications?.href} logout={portalLogoutAction}/>
        </div>
      </header>
      <main ref={contentRef} className={shell.main}>{children}</main>
    </div>
    <Drawer placement="left" isOpen={drawer} onOpenChange={changeDrawer} hideCloseButton>
      <DrawerContent id={drawerId} aria-label="Admin navigation" className={`${theme} ${shell.drawer}`}>{navigation(true)}</DrawerContent>
    </Drawer>
  </div>;
}
