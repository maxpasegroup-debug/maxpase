"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import styles from "./admin-tab-nav.module.css";

// Keep real navigation links so history, keyboard activation and opening a new tab still work.
export function AdminTabNav({ children, className, ...props }: ComponentPropsWithoutRef<"nav">) {
  const nav = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLAnchorElement | null>(null);
  useLayoutEffect(() => {
    const track = nav.current, line = marker.current;
    if (!track || !line) return;
    const active = track.querySelector<HTMLAnchorElement>("a[aria-current]:not([aria-current=false])");
    if (!active) { line.hidden = true; return; }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const place = (link: HTMLAnchorElement) => {
      const box = link.getBoundingClientRect(), rail = track.getBoundingClientRect();
      line.style.width = box.width + "px";
      line.style.transform = `translate(${box.left - rail.left + track.scrollLeft - track.clientLeft}px, ${box.bottom - rail.top - track.clientTop - 3}px)`;
      line.hidden = false;
      previous.current = link;
    };
    const show = (link: HTMLAnchorElement) => {
      if (track.scrollWidth > track.clientWidth) {
        const rail = track.getBoundingClientRect(), item = link.getBoundingClientRect();
        if (item.left < rail.left || item.right > rail.right) track.scrollLeft += item.left - rail.left - (rail.width - item.width) / 2;
      }
      place(link);
    };
    const memoryKey = "nicejobs.tabs." + location.pathname + "." + track.getAttribute("aria-label");
    const links = Array.from(track.querySelectorAll("a"));
    let from: HTMLAnchorElement | undefined;
    try {
      const saved = JSON.parse(sessionStorage.getItem(memoryKey) ?? "null");
      sessionStorage.removeItem(memoryKey);
      if (!previous.current && saved?.to === active.textContent && Date.now() - saved.at < 30000)
        from = links.find(link => link.textContent === saved.from);
    } catch { /* Navigation works with browser storage disabled. */ }
    if (from && from !== active && !reduce.matches) {
      place(from);
      line.getBoundingClientRect();
    }
    show(active);
    const resize = new ResizeObserver(() => show(active));
    resize.observe(track);
    for (const link of track.querySelectorAll("a")) resize.observe(link);
    const choose = (event: MouseEvent) => {
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest("a[href]");
      if (link instanceof HTMLAnchorElement && link.target !== "_blank") {
        try { sessionStorage.setItem(memoryKey, JSON.stringify({ from: active.textContent, to: link.textContent, at: Date.now() })); } catch { /* Optional across document loads. */ }
        place(link);
      }
    };
    const restore = () => show(active);
    track.addEventListener("click", choose, true);
    window.addEventListener("pageshow", restore);
    return () => { resize.disconnect(); track.removeEventListener("click", choose, true); window.removeEventListener("pageshow", restore); };
  }, [children]);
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
  }} data-admin-tabs="" ref={nav} className={[styles.track, className].filter(Boolean).join(" ")}>
    {children}<span ref={marker} className={styles.marker} aria-hidden="true" hidden/>
  </nav>;
}
