"use client";

import { inView, stagger, useAnimate } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import styles from "./landing.module.css";

export function LandingMotion({ children }: { children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const elements = Array.from(scope.current.querySelectorAll<HTMLElement>("[data-home-reveal], [data-home-stagger]"));
    const offscreen = elements.filter(element => {
      const bounds = element.getBoundingClientRect();
      return bounds.top >= window.innerHeight || bounds.bottom <= 0;
    });
    const running = new Set<ReturnType<typeof animate>>();
    const stopObserving = inView(offscreen, element => {
      if (preference.matches || element.contains(document.activeElement)) return;
      const group = element.hasAttribute("data-home-stagger");
      const targets = group ? Array.from(element.children) : element;
      const animation = animate(targets, { opacity: [0.25, 1], y: [20, 0] }, {
        duration: 0.48, delay: group ? stagger(0.08) : 0, ease: [0.22, 1, 0.36, 1],
      });
      running.add(animation);
      void animation.then(() => running.delete(animation));
    });
    function finishReveals() {
      if (preference.matches) running.forEach(animation => animation.complete());
    }
    preference.addEventListener("change", finishReveals);
    return () => {
      stopObserving();
      preference.removeEventListener("change", finishReveals);
    };
  }, [scope, animate]);

  return <div ref={scope} className={styles.page} data-jobs-landing="">{children}</div>;
}
