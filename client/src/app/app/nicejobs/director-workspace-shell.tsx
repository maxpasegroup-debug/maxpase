"use client";

import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bell, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, ChevronRight,
  Inbox, Folders, LayoutDashboard, Menu, Moon,
  ShieldCheck, Star, Sun, UsersRound, Wallet, X, type LucideIcon,
} from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Button, Drawer, DrawerContent, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import { niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { adminWorkAreas, type AdminGroup } from "@client/lib/admin-work-areas";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { DirectorAccountMenu, DirectorHelp, DirectorWorkspaceMenu } from "./director-workspace-menu";
import { useViewMotion } from "@client/components/ui/view-motion";
import { useAdminTheme } from "./admin-theme";
import shell from "./director-shell.module.css";

type Entry = { view: string; label: string };
type Props = {
  homeHref: string; base: string; accountName?: string; accountEmail?: string; accountRole?: string; company: string; division: string;
  groups: AdminGroup[]; activeView: string; preferenceScope?: string; query: Record<string, string | string[] | undefined>; children: ReactNode; hasUnreadNotifications?: boolean;
};
type Destination = Entry & { href: string };
type Theme = "light" | "dark";

const icons: Record<string, LucideIcon> = {
  jobs: BriefcaseBusiness, people: UsersRound, finance: Wallet,
  reports: ChartNoAxesCombined, settings: ShieldCheck, "workforce-command": Inbox,
  "registration-review": UsersRound, "office-admin": LayoutDashboard,
};
const mobileWidth = "(max-width: 56rem)";
const sidebarPreference = "nicejobs.admin.sidebar";
const secondaryViews = new Set([
  "workforce-command", "admin-search", "admin-notifications",
]);

function Brand({ href, symbolOnly }: { href: string; symbolOnly: boolean }) {
  return <Anchor className={shell.brand} href={href} aria-label="NICEJOBS home" title="Nice Jobs home">
    {symbolOnly ? <NiceJobsLogo symbolOnly themed /> :
      <span className={shell.brandText}><NiceJobsLogo themed /><small>Admin console</small></span>}
  </Anchor>;
}

function RailDropdown({ label, entries, Icon, isCurrent, selectedView, currentLocation, theme }: {
  label: string; entries: Destination[]; Icon: LucideIcon; isCurrent: boolean;
  selectedView: string; currentLocation: "page" | "location"; theme: Theme;
}) {
  const [open, setOpen] = useState(false);
  return <><Popover isOpen={open} onOpenChange={setOpen} placement="bottom-start" offset={4}>
    <PopoverTrigger>
      <Button type="button" variant="light" isIconOnly className={shell.navRow} aria-label={label}
        aria-current={isCurrent ? "location" : undefined}>
        <Icon size={18} aria-hidden="true"/>
      </Button>
    </PopoverTrigger>
    <PopoverContent aria-label={label} className={`${theme} ${shell.menuPanel} ${shell.railMenu}`}>
      <nav aria-label={label}><h2>{label}</h2>
        {entries.map(entry => <Anchor key={entry.view} href={entry.href}
          aria-current={entry.view === selectedView ? currentLocation : undefined}>{entry.label}</Anchor>)}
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
  const searchable = adminWorkAreas(groups, base, query);
  // Keep the posting tabs searchable, but use one sidebar entry and pin for the whole workspace.
  const hasPostings = searchable.some(group => group.entries.some(entry => entry.view === "templates"));
  const postingTab = (view: string) => hasPostings && (view === "drafts" || view === "published");
  const items = searchable.map(group => ({ ...group, entries: group.entries.filter(entry => !postingTab(entry.view)) }));
  const workspaceView = postingTab(activeView) ? "templates" : activeView;
  const entries = items.flatMap(group => group.entries);
  const storageKey = preferenceScope ? "nicejobs.admin.pins." + preferenceScope : "";
  const [saved, setSaved] = useState<{ key: string; views: string[] }>({ key: "", views: [] });
  const pinnedViews = saved.key === storageKey ? saved.views : [];
  const currentView = niceJobsSidebarView(workspaceView);
  const overview = entries.find(entry => entry.view === "office-admin");
  const parentView = currentView === "workforce-command" ? overview?.view : undefined;
  const selectedView = pinnedViews.includes(currentView) ? currentView : parentView ?? currentView;
  const currentLocation = selectedView === workspaceView ? "page" : "location";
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
  const unpinned = items.map(group => {
    const primary = group.entries.filter(entry => !secondaryViews.has(entry.view));
    // A specialist with access only to secondary pages still needs a sidebar entry.
    const visible = primary.length ? primary : group.entries;
    return { ...group, entries: visible.filter(entry => !pinnedViews.includes(entry.view)) };
  }).filter(group => group.entries.length > 0);
  const daily = unpinned.find(group => group.key === "daily")?.entries ?? [];
  const workspaces = unpinned.filter(group => group.key !== "daily");
  const currentArea = items.find(group => group.entries.some(entry => entry.view === currentView));
  const currentEntry = currentArea?.entries.find(entry => entry.view === currentView);
  const isPinned = currentEntry ? pinnedViews.includes(currentEntry.view) : false;
  function togglePin() {
    if (!currentEntry || !storageKey) return;
    const views = isPinned ? pinnedViews.filter(view => view !== currentEntry.view) : [...pinnedViews, currentEntry.view];
    setSaved({ key: storageKey, views });
    changePreference(storageKey, JSON.stringify(views));
  }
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
    function directLink(entry: Destination, label: string, Icon: LucideIcon) {
      return <><Anchor className={shell.navRow} href={entry.href} aria-label={rail ? label : undefined}
        aria-current={entry.view === selectedView ? currentLocation : undefined}>
        <Icon size={18} aria-hidden="true"/>{!rail && <span>{label}</span>}
      </Anchor>{rail && <span className={shell.railLabel} aria-hidden="true">{label}</span>}</>;
    }
    return <>
      <div className={shell.brandRow}><Brand href={homeHref} symbolOnly={rail}/>
        {!mobile && <Button isIconOnly disableRipple type="button" variant="light" className={`${shell.iconButton} ${shell.desktopToggle}`} aria-controls={sidebarId}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
            onPress={() => { setCollapsed(!collapsed); changePreference(sidebarPreference, collapsed ? "expanded" : "collapsed"); }}>
            <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true"/>
          </Button>}
        {mobile && <Button isIconOnly variant="light" className={shell.iconButton} aria-label="Close sidebar" onPress={() => changeDrawer(false)}>
          <X size={19} aria-hidden="true"/></Button>}
      </div>
      <nav className={shell.navigation} aria-label="Admin workspaces" data-rail={rail || undefined}>
        <ul className={shell.navList}>
          {daily.map(entry => <li key={entry.view}>{directLink(entry, entry.label, icons[entry.view] ?? LayoutDashboard)}</li>)}
          {pinned.map(entry => <li key={entry.view}>{directLink(entry, entry.label, Star)}</li>)}
          {workspaces.map(group => {
            const Icon = icons[group.key] ?? Folders;
            const isCurrent = group.key === currentArea?.key && !pinnedViews.includes(selectedView);
            const [first] = group.entries;
            return <li key={group.key} data-secondary={group.key === "reports" || group.key === "settings" || undefined}>
              {group.entries.length === 1 ? directLink(first, first.label, Icon)
                : rail ? <RailDropdown label={group.label} entries={group.entries} Icon={Icon} isCurrent={isCurrent}
                    selectedView={selectedView} currentLocation={currentLocation} theme={theme}/>
                : <details name={mobile ? drawerId : sidebarId} open={isCurrent}>
                  <summary className={shell.navRow} aria-current={isCurrent ? "location" : undefined}><Icon size={18} aria-hidden="true"/><span>{group.label}</span><ChevronDown size={14} aria-hidden="true"/></summary>
                  <div className={shell.navEntries}>
                    {group.entries.map(entry => <Anchor key={entry.view} href={entry.href}
                      aria-current={entry.view === selectedView ? currentLocation : undefined}>{entry.label}</Anchor>)}
                  </div>
                </details>}
            </li>;
          })}
        </ul>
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
            {overview && activeView !== overview.view ? <Anchor className={shell.crumbRoot} href={overview.href}>Admin</Anchor> : <span className={shell.crumbRoot}>Admin</span>}
            <ChevronRight size={13} aria-hidden="true"/>
            {currentArea && currentArea.key !== "daily" && <span className={shell.crumbArea}>{currentArea.label}<ChevronRight size={13} aria-hidden="true"/></span>}
            {currentEntry && currentView !== workspaceView ? <>
              <Anchor className={shell.crumbParent} href={currentEntry.href}>{currentEntry.label}</Anchor>
              <ChevronRight size={13} aria-hidden="true"/><span aria-current="page">Record details</span>
            </> : <span aria-current="page">{currentEntry?.label ?? "Workspace"}</span>}
          </nav>
          {currentEntry && storageKey && <Button isIconOnly type="button" variant="light" onPress={togglePin}
            className={`${shell.iconButton} ${shell.pinButton}`} aria-label={"Pin " + currentEntry.label + " to sidebar"} aria-pressed={isPinned}
            title={(isPinned ? "Unpin " : "Pin ") + currentEntry.label}><Star size={16} aria-hidden="true" fill={isPinned ? "currentColor" : "none"}/></Button>}
        </div>
        <div className={shell.topActions}>
          <DirectorWorkspaceMenu groups={searchable} activeView={activeView} theme={theme}/>
          <div className={shell.headerTools}><DirectorHelp theme={theme}/>{themeButton()}</div>
          {notifications && <Anchor className={shell.iconButton} href={notifications.href} aria-current={activeView === notifications.view ? "page" : undefined}
            title={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}
            aria-label={hasUnreadNotifications ? "My notifications (unread)" : "My notifications"}>
            <Bell size={19} aria-hidden="true"/>{hasUnreadNotifications && <span className={shell.unread} aria-hidden="true"/>}
          </Anchor>}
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
