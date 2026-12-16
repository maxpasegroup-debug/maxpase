"use client";
import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Dropdown, DropdownMenu, DropdownItem } from "@client/components/ui/primitives";
import { NavigationMenuTrigger } from "@client/components/ui/navigation-menu-trigger";
import { HeaderThemeSwitch } from "@client/components/ui/appearance";

import { motion, useReducedMotion, useScroll } from "framer-motion";
import type { portalPaths } from "@server/services/portals/sites";
import NextLink from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useState } from "react";
import { StartNow } from "./account-drawer";
import styles from "./landing.module.css";

const sections = [
  { id: "hero", label: "Home" },
  { id: "experience", label: "How it works" },
  { id: "roles", label: "Roles" },
  { id: "workspace", label: "Workspace" },
  { id: "questions", label: "FAQ" },
  { id: "contact", label: "Contact" }
];

export function LandingHeader({ paths, name }: { paths: ReturnType<typeof portalPaths>; name: string | null }) {
  const { home, login, signup } = paths;
  const accountLink = name === null ? { href: login, label: "Sign In" } : { href: paths.gateway, label: "Dashboard" };
  const segment = useSelectedLayoutSegment();
  const { scrollYProgress } = useScroll();
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState("hero");
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
    }, { rootMargin: "-16% 0px -60% 0px" });
    for (const { id } of sections) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return <header className={styles.header}>
    <div className={styles.headerInner}>
      <Link className={styles.brand} href={home} aria-label="NICEJOBS home">
        <NiceJobsLogo className={styles.fullLogo} />
        <NiceJobsLogo symbolOnly className={styles.compactLogo} />
      </Link>
      <nav aria-label="Main navigation" className={styles.nav}>
        {sections.map(({ id, label }) => <Anchor key={id} href={"#" + id} aria-current={active === id ? "location" : undefined}
          onClick={() => setActive(id)}>
          {active === id && <motion.span layoutId={reducedMotion ? undefined : "home-section-indicator"} aria-hidden="true" className={styles.navIndicator} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
          {label}</Anchor>)}
      </nav>
      <div className={styles.headerActions}>
        {name !== null ? <Link className={styles.profileLink} href={accountLink.href} aria-label={`Open dashboard, ${name}`} title={name}>
          <span aria-hidden="true" className={styles.profileAvatar}>{Array.from(name)[0]?.toLocaleUpperCase()}</span>
          <span className={styles.profileName}>{accountLink.label}</span>
        </Link> : <>
          <Link className={styles.signIn} href={login} scroll={false}>Sign In</Link>
          <StartNow signup={signup} />
        </>}
        {segment === null && <HeaderThemeSwitch label="Dark mode" />}
        <div className={styles.mobileMenu}>
          <Dropdown placement="bottom-end">
            <NavigationMenuTrigger label="Main navigation menu" />
            <DropdownMenu aria-label="Main navigation">
              {[...sections.map(({ id, label }) => ({ href: "#" + id, label })), accountLink].map(link =>
                <DropdownItem as={NextLink} className={styles.mobileMenuItem} key={link.href} href={link.href} aria-current={link.href === "#" + active ? "location" : undefined}>{link.label}</DropdownItem>)}
            </DropdownMenu>
          </Dropdown>
        </div>
      </div>
    </div>
    <motion.span aria-hidden="true" className={styles.readingProgress} style={{ scaleX: scrollYProgress }} />
  </header>;
}
