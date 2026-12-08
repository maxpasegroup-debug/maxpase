"use client";
import { LinkButton } from "@client/components/ui/link-button";
import { Drawer, DrawerContent } from "@client/components/ui/primitives";
import { useLaunchReady } from "@client/components/ui/app-motion";
import { useAppearanceChooserOpen } from "@client/components/ui/appearance";

import { ArrowRight } from "lucide-react";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { createContext, startTransition, useContext, useOptimistic, type ReactNode } from "react";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import styles from "./account.module.css";
import landingStyles from "./landing.module.css";

const DrawerControls = createContext<{
  dismiss: () => void;
  openSignup: () => void;
} | null>(null);
export const useAccountDrawerControls = () => useContext(DrawerControls);
export const useAccountDrawerDismiss = () => useAccountDrawerControls()?.dismiss;

export function StartNow({ signup, label = "Start Now", className = landingStyles.primaryButton }: {
  signup: string; label?: string; className?: string;
}) {
  const drawer = useAccountDrawerControls();
  return <LinkButton href={signup} scroll={false} color="primary" className={className}
    aria-haspopup="dialog" onNavigate={drawer ? (event: { preventDefault: () => void }) => {
      event.preventDefault();
      drawer.openSignup();
    } : undefined}>{label} <ArrowRight size={19} aria-hidden="true" /></LinkButton>;
}

export function AccountDrawer({ home, signup, landing, children }: { home: string; signup: string; landing: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const ready = useLaunchReady();
  const chooserOpen = useAppearanceChooserOpen();
  const accountRoute = segment === "login" || segment === "signup";
  const [view, setView] = useOptimistic<"closed" | "opening" | "routed">(accountRoute ? "routed" : "closed");

  function openSignup() {
    startTransition(() => {
      setView("opening");
      router.push(signup, { scroll: false });
    });
  }

  function dismiss() {
    startTransition(() => {
      setView("closed");
      router.replace(home, { scroll: false });
    });
  }

  if (segment === "signup") return <>{children}</>;
  return <DrawerControls.Provider value={{ dismiss, openSignup }}>
    {landing}
    {accountRoute && !ready && <div hidden>{children}</div>}
    <Drawer isOpen={view !== "closed" && ready && !chooserOpen} onClose={dismiss} placement="right" backdrop="blur"
      hideCloseButton classNames={{ wrapper: styles.drawerFrame, base: styles.drawer, backdrop: styles.drawerBackdrop }}>
      <DrawerContent aria-label={segment === "login" ? "Sign in" : "Create account"}>
        {view === "opening" ? <div className={styles.drawerLoading}><ResponseSkeleton label="Loading signup…" /></div> : children}
      </DrawerContent>
    </Drawer>
    {!accountRoute && children}
  </DrawerControls.Provider>;
}
