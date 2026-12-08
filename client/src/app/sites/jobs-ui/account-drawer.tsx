"use client";
import { Anchor } from "@client/components/ui/navigation";
import { Drawer, DrawerContent } from "@client/components/ui/primitives";
import { useLaunchReady } from "@client/components/ui/app-motion";
import { useAppearanceChooserOpen } from "@client/components/ui/appearance";

import { ArrowRight } from "lucide-react";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { createContext, startTransition, useContext, useOptimistic, type ReactNode } from "react";
import styles from "./account.module.css";
import landingStyles from "./landing.module.css";

const DrawerDismiss = createContext<(() => void) | null>(null);
export const useAccountDrawerDismiss = () => useContext(DrawerDismiss);

export function StartNow({ signup, label = "Start Now", className = landingStyles.primaryButton }: {
  signup: string; label?: string; className?: string;
}) {
  return <Anchor href={signup} className={className}>{label} <ArrowRight size={19} aria-hidden="true" /></Anchor>;
}

export function AccountDrawer({ home, landing, children }: { home: string; landing: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const ready = useLaunchReady();
  const chooserOpen = useAppearanceChooserOpen();
  const login = segment === "login";
  const [open, setOpen] = useOptimistic(login);

  function dismiss() {
    startTransition(() => {
      setOpen(false);
      router.replace(home, { scroll: false });
    });
  }

  return <DrawerDismiss.Provider value={dismiss}>
    {landing}
    {login && !ready && <div hidden>{children}</div>}
    <Drawer isOpen={open && ready && !chooserOpen} onClose={dismiss} placement="right" backdrop="blur"
      hideCloseButton classNames={{ wrapper: styles.drawerFrame, base: styles.drawer, backdrop: styles.drawerBackdrop }}>
      <DrawerContent aria-label="Sign in">{children}</DrawerContent>
    </Drawer>
    {!login && children}
  </DrawerDismiss.Provider>;
}
