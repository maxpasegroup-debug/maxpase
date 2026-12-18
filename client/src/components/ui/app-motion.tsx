"use client";

import { inView } from "framer-motion";
import { usePathname, useSearchParams, useSelectedLayoutSegments } from "next/navigation";
import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { reducedMotionQuery, reveal } from "./view-motion";
import styles from "./app-motion.module.css";
import { MainLoader } from "./main-loader";

const LaunchReady = createContext(true);
export const useLaunchReady = () => useContext(LaunchReady);


function RouteMotion({ root }: { root: RefObject<HTMLDivElement | null> }) {
  const previousMain = useRef<Element | null>(null);
  const pathname = usePathname();
  const query = useSearchParams()?.toString() ?? "";
  useLayoutEffect(() => {
    const element = root.current?.querySelector("main") ?? root.current;
    if (
      !element || element.closest("[data-admin-theme]") ||
      (element === previousMain.current &&
        element.closest("[data-jobs-landing], .nj-dashboard-unified"))
    )
      return;
    previousMain.current = element;
    const animation = reveal(element);
    return () => animation?.cancel();
  }, [pathname, query, root]);

  useEffect(() => {
    const page = root.current;
    if (
      !page || page.querySelector("[data-admin-theme]") ||
      !("IntersectionObserver" in window) ||
      window.matchMedia(reducedMotionQuery).matches
    )
      return;
    const sections = Array.from(page.querySelectorAll("main section")).filter(
      (section) => {
        if (section.closest("[data-jobs-landing], [inert], [hidden]"))
          return false;
        const bounds = section.getBoundingClientRect();
        return bounds.height > 0 && bounds.top >= window.innerHeight;
      },
    );
    if (sections.length)
      return inView(sections, (section) => {
        if (!section.contains(document.activeElement)) reveal(section);
      });
  }, [pathname, query, root]);

  useEffect(() => {
    function onHashChange() {
      let id: string;
      try {
        id = decodeURIComponent(location.hash.slice(1));
      } catch {
        return;
      }
      const section = document.getElementById(id);
      if (section && !section.closest("[data-admin-theme]")) reveal(section);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
  return null;
}

export function AppMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const segments = useSelectedLayoutSegments();
  // Let the admin route's own loader show on the very first paint, before hydration.
  const admin = segments?.[0] === "sites" && segments[2] === "admin";
  const [phase, setPhase] = useState<"initial" | "loading" | "ready">(
    "initial",
  );

  useLayoutEffect(() => {
    if (root.current?.querySelector("[data-admin-theme]")) {
      setPhase("ready");
      return;
    }
    const reduced = window.matchMedia(reducedMotionQuery).matches;
    setPhase("loading");
    const timer = window.setTimeout(() => setPhase("ready"), reduced ? 200 : 1600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <LaunchReady.Provider value={phase === "ready"}>
      <div ref={root} inert={phase === "loading"}>
        {children}
      </div>
      {phase === "ready" && (
        <Suspense fallback={null}>
          <RouteMotion root={root} />
        </Suspense>
      )}
      {!admin && phase !== "ready" && (
        <div className={styles.splash} data-launch-splash="" data-loading={phase === "loading"}>
          <MainLoader />
        </div>
      )}
    </LaunchReady.Provider>
  );
}
