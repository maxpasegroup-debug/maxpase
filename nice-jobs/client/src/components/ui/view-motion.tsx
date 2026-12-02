"use client";

import { animate } from "framer-motion";
import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

export function reveal(element: Element) {
  if (window.matchMedia(reducedMotionQuery).matches) return;
  return animate(element, { opacity: [0.45, 1] }, { duration: 0.24, ease: "easeOut" });
}

// Animate the existing element so focus, form values and media playback survive view changes.
export function useViewMotion<T extends HTMLElement>(view: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const animation = reveal(ref.current);
    return () => animation?.cancel();
  }, [view]);
  return ref;
}

export function MotionPanel({ view, ...props }: ComponentPropsWithoutRef<"div"> & { view: string }) {
  const ref = useViewMotion<HTMLDivElement>(view);
  return <div ref={ref} {...props} />;
}
