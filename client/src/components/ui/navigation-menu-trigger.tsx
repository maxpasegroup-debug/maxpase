"use client";

import { Button, DropdownTrigger } from "./primitives";
import styles from "./navigation-menu-trigger.module.css";

export function NavigationMenuTrigger({ label, children }: { label: string; children?: string }) {
  return (
    <DropdownTrigger>
      <Button type="button" aria-label={label} isIconOnly={!children} variant="light" disableAnimation
        className={styles.trigger}>
        <span className={styles.icon} aria-hidden="true"><span /><span /><span /></span>
        {children}
      </Button>
    </DropdownTrigger>
  );
}
