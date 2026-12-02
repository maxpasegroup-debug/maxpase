"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Zap } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import styles from "./director-dashboard.module.css";

export function DashboardActions({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Popover placement="bottom-end" isOpen={open} onOpenChange={setOpen}>
    <PopoverTrigger><Button className={styles.actionsTrigger} size="sm"><Zap size={15} aria-hidden="true" /> Quick actions <ChevronDown size={13} aria-hidden="true" /></Button></PopoverTrigger>
    <PopoverContent className={`light ${styles.actionsMenu}`} aria-label="Quick actions">
      <nav aria-label="Quick actions" onClick={event => { if (event.target instanceof Element && event.target.closest("a")) setOpen(false); }}>{children}</nav>
    </PopoverContent>
  </Popover>;
}
