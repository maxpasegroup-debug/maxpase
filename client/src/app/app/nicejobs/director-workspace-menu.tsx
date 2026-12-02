"use client";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Modal, ModalBody, ModalContent, ModalHeader, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import { participantInitials } from "@client/lib/participant-language";
import { TextField } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import styles from "./director-shell.module.css";
import { Bell, Building2, ChevronRight, CircleHelp, FileSearch, LogOut, Search } from "lucide-react";

type Theme = "light" | "dark";
type Group = { key: string; label: string; entries: { view: string; label: string; href: string }[] };

export function DirectorWorkspaceMenu({ groups, activeView, theme }: { groups: Group[]; activeView: string; theme: Theme }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [shortcut, setShortcut] = useState("Ctrl K");
  const trigger = useRef<HTMLButtonElement>(null), list = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null);
  const term = search.trim().toLowerCase();
  const matches = groups.map(group => ({
    ...group, entries: group.entries.filter(entry => (group.label + " " + entry.label).toLowerCase().includes(term)),
  })).filter(group => group.entries.length);
  const finder = groups.flatMap(group => group.entries).find(entry => entry.view === "admin-search");
  const records = finder && term ? finder.href + "&" + new URLSearchParams({search: search.trim()}) : undefined;
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setSearch("");
  }
  useEffect(() => {
    if (/Mac|iPhone|iPad/i.test(navigator.platform)) setShortcut("⌘ K");
    function hotkey(event: globalThis.KeyboardEvent) {
      if (event.isComposing || event.repeat || event.altKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]') && !open) return;
      event.preventDefault();
      if (!open) trigger.current?.focus();
      changeOpen(!open);
    }
    document.addEventListener("keydown", hotkey);
    return () => document.removeEventListener("keydown", hotkey);
  }, [open]);

  function moveFocus(event: KeyboardEvent) {
    const links = Array.from(list.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []);
    if (!links.length) return;
    const position = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "Enter" && document.activeElement === input.current) {
      event.preventDefault();
      links[0].click();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      links[(position + 1) % links.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (position === 0) input.current?.focus();
      else links[position < 0 ? links.length - 1 : position - 1].focus();
    }
  }
  return <>
    <Button ref={trigger} type="button" variant="light" aria-label="Search admin workspaces" aria-haspopup="dialog" aria-expanded={open}
      aria-keyshortcuts="Meta+k Control+k" className={styles.searchTrigger} onPress={() => changeOpen(true)}>
      <Search size={16} aria-hidden="true"/><span>{finder ? "Search pages or records…" : "Search workspaces…"}</span><kbd aria-hidden="true">{shortcut}</kbd>
    </Button>
    <Modal isOpen={open} onOpenChange={changeOpen} placement="center" scrollBehavior="inside" classNames={{base:`${theme} ${styles.searchPanel}`}}>
      <ModalContent aria-label="Search admin workspaces">
        <ModalHeader className={styles.searchHeading}>Search workspaces</ModalHeader>
        <ModalBody className={styles.searchBody} onKeyDown={moveFocus}>
          <TextField autoFocus ref={input} maxLength={200} type="search" aria-label="Search workspaces and records" placeholder="Type to search…" value={search}
            onValueChange={setSearch} startContent={<Search size={18} aria-hidden="true"/>}/>
          <nav ref={list} className={styles.searchResults} aria-label="Matching workspaces">
            {matches.map(group => <section key={group.key}><h2>{group.label}</h2>
              {group.entries.map(entry => <Link key={entry.view} href={entry.href} prefetch={false} aria-current={entry.view === activeView ? "page" : undefined}
                onNavigate={() => changeOpen(false)}>{entry.label}</Link>)}
            </section>)}
            {!matches.length && <p role="status">No matching workspaces.</p>}
            {records && <Link className={styles.recordLink} href={records} prefetch={false} onNavigate={() => changeOpen(false)}>
              <FileSearch size={17} aria-hidden="true"/><span>Search records for “{search.trim()}”</span>
            </Link>}
          </nav>
        </ModalBody>
      </ModalContent>
    </Modal>
  </>;
}

export function DirectorHelp({ theme }: { theme: Theme }) {
  return <Popover placement="bottom-end">
    <PopoverTrigger><Button isIconOnly variant="light" aria-label="Admin help" title="Admin help" className={styles.iconButton}>
      <CircleHelp size={18} aria-hidden="true"/></Button></PopoverTrigger>
    <PopoverContent aria-label="Admin help" className={`${theme} ${styles.menuPanel} ${styles.helpPanel}`}>
      <strong>Admin help</strong><p>Search for a workspace or select it from the sidebar. Contact your HR administrator if you need access.</p>
    </PopoverContent>
  </Popover>;
}

export function DirectorAccountMenu({ name, email, role, company, division, companyHref, notificationsHref, logout, theme }: {
  name: string; email?: string; role?: string; company: string; division: string; companyHref?: string; notificationsHref?: string;
  logout: (data: FormData) => Promise<void>; theme: Theme;
}) {
  const form = useRef<HTMLFormElement>(null);
  const initials = participantInitials(name);
  const accountLabel = `Account menu for ${name}`;
  const identity = <div className={styles.profileIdentity}>
    <div className={styles.profileIdentityRow}>
      <span className={styles.profileAvatar} aria-hidden="true">{initials}</span>
      <div className={styles.profileText}><strong>{name}</strong>{email && <span>{email}</span>}</div>
    </div>
    <div className={styles.profileWorkspace}><Building2 size={16} aria-hidden="true"/>
      <div><strong>{company}</strong><span>{[role, division].filter(Boolean).join(" · ")}</span></div>
    </div>
  </div>;
  return <Form action={logout} ref={form} className={styles.headerProfile}>
    <HiddenField name="site" value="jobs"/>
    <Dropdown placement="bottom-end" offset={8} classNames={{ content: `${theme} ${styles.menuPanel} ${styles.profilePanel}` }}>
      <DropdownTrigger><Button type="button" variant="light" aria-label={accountLabel} title={accountLabel} className={styles.accountTrigger}>
        <span className={styles.avatar} aria-hidden="true">{initials}</span>
      </Button></DropdownTrigger>
      <DropdownMenu aria-label={accountLabel} topContent={identity} classNames={{base: styles.profileMenu, list: styles.profileLinks}}
        onAction={key => { if (key === "logout") form.current?.requestSubmit(); }}>
        {companyHref ? <DropdownItem key="company" href={companyHref} className={styles.profileItem}
          startContent={<Building2 size={17} aria-hidden="true"/>} endContent={<ChevronRight size={14} aria-hidden="true"/>}>Companies and brands</DropdownItem> : null}
        {notificationsHref ? <DropdownItem key="notifications" href={notificationsHref} className={styles.profileItem}
          startContent={<Bell size={17} aria-hidden="true"/>} endContent={<ChevronRight size={14} aria-hidden="true"/>}>My notifications</DropdownItem> : null}
        <DropdownItem key="logout" className={`${styles.profileItem} ${styles.profileLogout}`}
          startContent={<LogOut size={17} aria-hidden="true"/>}>Sign out</DropdownItem>
      </DropdownMenu>
    </Dropdown>
  </Form>;
}
