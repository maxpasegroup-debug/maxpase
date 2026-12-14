"use client";

import type { ComponentPropsWithoutRef } from "react";
import styles from "./admin-tab-nav.module.css";

// Keep real navigation links so history, keyboard activation and opening a new tab still work.
export function AdminTabNav({ children, className, ...props }: ComponentPropsWithoutRef<"nav">) {
  return <nav {...props} onKeyDown={event => {
    props.onKeyDown?.(event);
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>("a[href]"));
    const index = links.indexOf(event.target as HTMLAnchorElement);
    if (index < 0) return;
    const destination = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: links.length - 1 }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    links[(destination + links.length) % links.length].focus();
  }} data-admin-tabs="" className={[styles.track, className].filter(Boolean).join(" ")}>
    {children}
  </nav>;
}
