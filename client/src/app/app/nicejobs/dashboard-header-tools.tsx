"use client";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { LinkButton } from "@client/components/ui/link-button";
import { Anchor } from "@client/components/ui/navigation";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Popover, PopoverContent, PopoverTrigger, Modal, ModalContent, ModalHeader, ModalBody, ModalFooter } from "@client/components/ui/primitives";

import { ArrowRight, Bell, BellOff, CheckCheck, ChevronDown, ChevronRight, CircleHelp, FolderOpen, LogOut, Search, Target, UserRound } from "lucide-react";
import NextLink from "next/link";
import { useRef, useState } from "react";
import { participantHeaderCopy, participantInitials, participantLabels } from "@client/lib/participant-language";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import styles from "./dashboard-header-tools.module.css";

export type NotificationPreview = {
  status: "AVAILABLE" | "UNAVAILABLE" | "UNAUTHORIZED";
  count: number;
  items: { id: string; title: string; message: string; date: string }[];
};

export function DashboardHeaderTools({ base, name, email, language, notifications, openProfile, exitDemo }: {
  base: string; name: string; email: string; language?: string; notifications: NotificationPreview; openProfile: () => void; exitDemo?: (form: FormData) => Promise<void>;
}) {
  const words = participantLabels(language);
  const copy = participantHeaderCopy(language);
  const [panel, setPanel] = useState<"account" | "notifications" | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const logoutForm = useRef<HTMLFormElement>(null);
  const initials = participantInitials(name, language);
  const inbox = base + "?view=notifications";
  const available = notifications.status === "AVAILABLE";
  const accountItems = [
    { key: "worker-profile", label: words.profile, Icon: UserRound },
    { key: "search", label: "Search workspace", Icon: Search },
    { key: "vision", label: words.plan, Icon: Target },
    { key: "worker-help", label: words.help, Icon: CircleHelp },
    ...(!exitDemo ? [{ key: "programs", label: copy.records, Icon: FolderOpen }] : []),
    { key: "logout", label: exitDemo ? "Exit demo" : copy.signOut, Icon: LogOut }
  ];
  return <div className="nj-dashboard-tools">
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
            <li key={item.id}><Anchor href={inbox + "&read=unread#notification-" + encodeURIComponent(item.id)}>
              <span className={styles.unreadDot} /><span><strong>{item.title}</strong><span>{item.message}</span><small>{item.date}</small></span>
            </Anchor></li>)}</ul> : <div className={styles.empty}>
              <span className={styles.emptyIcon}>{available ? <CheckCheck size={24} /> : <BellOff size={23} />}</span>
              {available ? <><strong>{copy.caughtUp}</strong><p>{copy.empty}</p></> : <p>{notifications.status === "UNAUTHORIZED" ? copy.locked : copy.unavailable}</p>}
            </div>}
          <LinkButton href={inbox} className={styles.footer} variant="light" endContent={<ArrowRight size={16} />}>{copy.open}</LinkButton>
        </div>
      </PopoverContent>
    </Popover>
    <Dropdown placement="bottom-end" offset={10} isOpen={panel === "account"}
      onOpenChange={open => setPanel(previous => open ? "account" : previous === "account" ? null : previous)}
      classNames={{ content: styles.surface }}>
      <DropdownTrigger><Button variant="light" className={`nj-profile-trigger ${styles.profile}`} aria-label={`${copy.account} · ${name}`}>
        <span className={styles.avatar} aria-hidden="true">{initials || <UserRound size={17} />}</span>
        <span className="nj-profile-name">{name}</span><ChevronDown size={15} aria-hidden="true" />
      </Button></DropdownTrigger>
      <DropdownMenu aria-label={copy.account} items={accountItems} classNames={{ base: styles.account, list: styles.menuList }} itemClasses={{ base: styles.menuItem, title: styles.menuTitle }}
        topContent={<div className={styles.identity}><span aria-hidden="true" className={styles.avatar}>{initials || <UserRound size={21} />}</span><div><strong>{name}</strong><span>{email}</span></div></div>}>
        {({ key, label, Icon }) => <DropdownItem key={key}
          {...(key === "worker-profile" && { as: NextLink, onNavigate: (event: { preventDefault(): void }) => {
            event.preventDefault();
            openProfile();
          } })}
          href={key === "logout" ? undefined : base + "?view=" + key}
          onPress={key === "logout" ? () => setConfirmExit(true) : undefined}
          className={key === "logout" ? styles.logout : undefined}
          startContent={<span className={styles.menuIcon}><Icon size={17} /></span>}
          endContent={key !== "logout" && <ChevronRight size={15} className={styles.chevron} />}>{label}</DropdownItem>}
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
