"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { Anchor } from "@client/components/ui/navigation";
import styles from "./workforce-control-nav.module.css";

type Tab = { id: string; label: string; href: string };

export function WorkforceControlNav({ current, tabs }: { current: string; tabs: Tab[] }) {
  const reduceMotion = useReducedMotion();
  const [selected, select] = useState(current);
  useEffect(() => {
    const restoreSelection = () => select(current);
    restoreSelection();
    window.addEventListener("pageshow", restoreSelection);
    return () => window.removeEventListener("pageshow", restoreSelection);
  }, [current]);
  return <div className={styles.container}><nav aria-label="Workforce control" className={styles.track}>
    {tabs.map(tab => <Anchor key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}
      data-selected={selected === tab.id || undefined} onClick={event => {
        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) select(tab.id);
      }}>
      {selected === tab.id && <motion.span aria-hidden="true" className={styles.pill}
        layoutId={reduceMotion ? undefined : "workforce-control-selection"} initial={false}
        transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: reduceMotion ? 0 : 0.26 }}/>}
      <span className={styles.label}>{tab.label}</span>
    </Anchor>)}
  </nav></div>;
}
