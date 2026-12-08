"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import styles from "./director-dashboard.module.css";

export function DashboardActions({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Popover placement="bottom-end" isOpen={open} onOpenChange={setOpen}>
    <PopoverTrigger><Button className={styles.actionsTrigger} size="sm">More actions <ChevronDown size={13} aria-hidden="true" /></Button></PopoverTrigger>
    <PopoverContent className={styles.actionsMenu} aria-label="More quick links">
      <nav aria-label="More quick links" onClick={event => { if (event.target instanceof Element && event.target.closest("a")) setOpen(false); }}>{children}</nav>
    </PopoverContent>
  </Popover>;
}
