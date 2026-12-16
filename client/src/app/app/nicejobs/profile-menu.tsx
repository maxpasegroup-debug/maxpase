"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, List } from "lucide-react";
import styles from "./overview-account.module.css";

export function ProfileMenu({ current, children }: { current: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const router = useRouter();
  useEffect(() => {
    // Older earnings pages linked straight to the target field on the combined profile.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("section") && url.hash === "#nicejobs-monthly-target") {
      url.searchParams.set("section", "target");
      router.replace(url.pathname + url.search + url.hash);
    }
  }, [router]);
  return <aside className={styles.sidebar} aria-label="Profile options">
    <button type="button" className={styles.menuToggle} aria-expanded={open} aria-controls={menuId}
      onClick={() => setOpen(!open)}>
      <List size={18} aria-hidden="true"/><span>Profile menu <strong>{current}</strong></span>
      <ChevronDown size={16} aria-hidden="true"/>
    </button>
    <div id={menuId} className={styles.menuBody} data-open={open} onClick={event => {
      if (open && event.target instanceof Element && event.target.closest('a[aria-current="page"]')) setOpen(false);
    }}>{children}</div>
  </aside>;
}
