"use client";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { HeaderThemeSwitch } from "@client/components/ui/appearance";
import { TextField } from "@client/components/ui/form-fields";
import { LinkButton } from "@client/components/ui/link-button";
import { Anchor } from "@client/components/ui/navigation";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Popover, PopoverContent, PopoverTrigger, Modal, ModalContent, ModalHeader, ModalBody, ModalFooter } from "@client/components/ui/primitives";

import { ArrowRight, Bell, BellOff, CheckCheck, ChevronDown, ChevronRight, CircleHelp, FolderOpen, LogOut, Search, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { participantHeaderCopy, participantInitials, participantLabels } from "@client/lib/participant-language";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import styles from "./dashboard-header-tools.module.css";

export type NotificationPreview = {
  status: "AVAILABLE" | "UNAVAILABLE" | "UNAUTHORIZED";
  count: number;
  items: { id: string; title: string; message: string; date: string; href?: string }[];
};

function HeaderSearch({ base, compact = false }: { base: string; compact?: boolean }) {
  return <Form role="search" aria-label="Workspace search" action={base} method="get"
    className={compact ? styles.searchPanel : styles.inlineSearch}>
    <HiddenField name="view" value="search" />
    <TextField type="search" name="search" aria-label="Search workspace" placeholder="Search"
      maxLength={120} enterKeyHint="search" autoFocus={compact} autoComplete="off"
      classNames={{ inputWrapper: styles.searchField, input: styles.searchInput }}
      startContent={<Button isIconOnly type="submit" variant="light" radius="full"
        aria-label="Submit workspace search" className={styles.searchSubmit}><Search size={17} aria-hidden="true"/></Button>} />
  </Form>;
}

export function DashboardHeaderTools({ base, view, name, email, language, notifications, exitDemo, levelWorkspace }: {
  levelWorkspace?: boolean; base: string; view: string; name: string; email: string; language?: string; notifications: NotificationPreview; exitDemo?: (form: FormData) => Promise<void>;
}) {
  const words = participantLabels(language);
  const copy = participantHeaderCopy(language);
  const [panel, setPanel] = useState<"account" | "notifications" | "search" | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const logoutForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (panel !== "search") return;
    const mobile = window.matchMedia("(max-width: 760px)");
    const closeOnDesktop = () => { if (!mobile.matches) setPanel(null); };
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, [panel]);
  const initials = participantInitials(name, language);
  const profileLabel = `${name} · ${words.profile}`;
  const avatar = <span className={styles.avatar} aria-hidden="true">{initials || <UserRound size={17} />}</span>;
  const inbox = base + "?view=notifications";
  const available = notifications.status === "AVAILABLE";
  const accountItems = [
    { key: "worker-profile", label: name, Icon: UserRound },
    ...(!levelWorkspace ? [{ key: "worker-help", label: words.help, Icon: CircleHelp }] : []),
    ...(!exitDemo ? [{ key: "programs", label: copy.records, Icon: FolderOpen }] : []),
    { key: "logout", label: exitDemo ? "Exit demo" : copy.signOut, Icon: LogOut }
  ];
  return <div className="nj-dashboard-tools">
    {view !== "search" && <>
      <HeaderSearch base={base} />
      <Popover placement="bottom-end" offset={8} isOpen={panel === "search"}
        onOpenChange={open => setPanel(previous => open ? "search" : previous === "search" ? null : previous)}
        classNames={{ content: styles.searchPopover }}>
        <PopoverTrigger><Button isIconOnly variant="light" radius="full" aria-label="Open workspace search"
          className={styles.mobileSearch}><Search size={18} aria-hidden="true"/></Button></PopoverTrigger>
        <PopoverContent aria-label="Workspace search"><HeaderSearch base={base} compact /></PopoverContent>
      </Popover>
    </>}
    <Popover placement="bottom-end" offset={10} isOpen={panel === "notifications"}
      onOpenChange={open => setPanel(previous => open ? "notifications" : previous === "notifications" ? null : previous)}
      classNames={{ content: styles.surface }}>
      <PopoverTrigger><Button isIconOnly variant="light" radius="full" className={styles.bell}
        aria-label={available && notifications.count ? `${copy.notifications}, ${copy.unread} ${notifications.count}` : copy.notifications}>
        <Bell size={20} aria-hidden="true" />{available && notifications.count > 0 && <span className={styles.dot} aria-hidden="true" />}
      </Button></PopoverTrigger>
      <PopoverContent aria-label={copy.notifications}>
        <div className={styles.preview}>
          <header className={styles.previewHead}><h2>{copy.notifications}</h2>{available && <span className={styles.count}>{copy.unread} · {notifications.count}</span>}</header>
          {notifications.items.length ? <ul className={styles.updates}>{notifications.items.map(item =>
            <li key={item.id}><Anchor href={item.href ?? (inbox + "&read=unread#notification-" + encodeURIComponent(item.id))}>
              <span className={styles.unreadDot} /><span><strong>{item.title}</strong><span>{item.message}</span><small>{item.date}</small></span>
            </Anchor></li>)}</ul> : <div className={styles.empty}>
              <span className={styles.emptyIcon}>{available ? <CheckCheck size={24} /> : <BellOff size={23} />}</span>
              {available ? <><strong>{copy.caughtUp}</strong><p>{copy.empty}</p></> : <p>{notifications.status === "UNAUTHORIZED" ? copy.locked : copy.unavailable}</p>}
            </div>}
          <LinkButton href={inbox} className={styles.footer} variant="light" endContent={<ArrowRight size={16} />}>{copy.open}</LinkButton>
        </div>
      </PopoverContent>
    </Popover>
    <HeaderThemeSwitch label={copy.darkMode} />
    <Dropdown placement="bottom-end" offset={10} isOpen={panel === "account"}
      onOpenChange={open => setPanel(previous => open ? "account" : previous === "account" ? null : previous)}
      classNames={{ content: styles.surface }}>
      <DropdownTrigger><Button variant="light" className={`nj-profile-trigger ${styles.accountToggle}`} aria-label={`${copy.account} · ${name}`}>
        {avatar}<span className="nj-profile-name">{name}</span><ChevronDown size={15} aria-hidden="true" />
      </Button></DropdownTrigger>
      <DropdownMenu aria-label={copy.account} items={accountItems} classNames={{ base: styles.account, list: styles.menuList }}
        itemClasses={{ base: styles.menuItem, title: styles.menuTitle }}>
        {({ key, label, Icon }) => {
          const isProfile = key === "worker-profile";
          const isLogout = key === "logout";
          return <DropdownItem key={key} textValue={label} aria-label={isProfile ? profileLabel : undefined}
            href={isLogout ? undefined : base + "?view=" + key}
            onPress={isLogout ? () => setConfirmExit(true) : undefined}
            className={isLogout ? styles.logout : undefined}
            description={isProfile ? email : undefined}
            classNames={isProfile ? { base: styles.identity, title: styles.identityName, description: styles.identityEmail } : undefined}
            startContent={isProfile ? avatar : <span className={styles.menuIcon}><Icon size={17} /></span>}
            endContent={!isLogout && <ChevronRight size={15} className={styles.chevron} aria-hidden="true"/>}>{label}</DropdownItem>;
        }}
      </DropdownMenu>
    </Dropdown>
    <Modal isOpen={confirmExit} onOpenChange={setConfirmExit}><ModalContent><ModalHeader>{exitDemo ? "Exit demo?" : "Sign out?"}</ModalHeader>
      <ModalBody>{exitDemo ? "You will return to the NICEJOBS landing page." : "This ends your current NICEJOBS session."}</ModalBody><ModalFooter>
      <Button variant="light" onPress={() => setConfirmExit(false)}>Cancel</Button>
      <Button color="primary" onPress={() => { setConfirmExit(false); logoutForm.current?.requestSubmit(); }}>{exitDemo ? "Exit demo" : "Confirm sign out"}</Button>
      </ModalFooter></ModalContent></Modal>
    <Form hidden ref={logoutForm} action={exitDemo ?? portalLogoutAction}><HiddenField name="site" value="jobs" /></Form>
  </div>;
}
