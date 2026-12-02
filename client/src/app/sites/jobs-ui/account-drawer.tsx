"use client";
import { LinkButton } from "@client/components/ui/link-button";
import { Drawer, DrawerContent } from "@client/components/ui/primitives";
import { useLaunchReady } from "@client/components/ui/app-motion";
import { useAppearanceChooserOpen } from "@client/components/ui/appearance";

import { ArrowRight } from "lucide-react";
import { useRouter, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { createContext, startTransition, useContext, useEffect, useOptimistic, useState, type ReactNode } from "react";
import styles from "./account.module.css";
import landingStyles from "./landing.module.css";
import { Introduction, prefetchIntroduction } from "./start-now";

const DrawerControls = createContext<{
  dismiss: () => void; saving: boolean; setSaving: (saving: boolean) => void;
  signup: string; openSignup: () => void; language: string; setLanguage: (value: string) => void;
  languageMenuOpen: boolean; setLanguageMenuOpen: (open: boolean) => void;
} | null>(null);
export const useAccountDrawerControls = () => useContext(DrawerControls);
export const useAccountDrawerDismiss = () => useAccountDrawerControls()?.dismiss;

export function StartNow({ signup, label = "Start Now", className = landingStyles.primaryButton }: {
  signup: string; label?: string; className?: string;
}) {
  const drawer = useAccountDrawerControls();
  return <LinkButton href={signup + "?intro=1"} scroll={false} color="primary" className={className}
    aria-haspopup="dialog" onNavigate={drawer ? (event: { preventDefault: () => void }) => {
      event.preventDefault();
      drawer.openSignup();
    } : undefined}>{label} <ArrowRight size={19} aria-hidden="true" /></LinkButton>;
}

export function PendingIntroduction() {
  const drawer = useAccountDrawerControls();
  if (!drawer) return null;
  return <Introduction signup={drawer.signup} selectedLanguage={drawer.language} setSelectedLanguage={drawer.setLanguage}
    languageMenuOpen={drawer.languageMenuOpen} setLanguageMenuOpen={drawer.setLanguageMenuOpen}
    onClose={drawer.dismiss} saving={drawer.saving} setSaving={drawer.setSaving} />;
}

export function AccountDrawer({ home, signup, signedIn, landing, children }: { signedIn: boolean; home: string; signup: string; landing: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const search = useSearchParams();
  const ready = useLaunchReady();
  const chooserOpen = useAppearanceChooserOpen();
  const accountRoute = segment === "login" || segment === "signup";
  const introOpen = segment === "signup" && search?.get("intro") === "1";
  const [saving, setSaving] = useState(false);
  // Keep the choice when the signup route takes over from the pending drawer.
  const [language, setLanguage] = useState("");
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [view, setView] = useOptimistic<"closed" | "opening" | "routed">(accountRoute ? "routed" : "closed");
  useEffect(() => { if (!signedIn) prefetchIntroduction(signup); }, [signedIn, signup]);

  function openSignup() {
    setLanguage("");
    setLanguageMenuOpen(false);
    startTransition(() => {
      setView("opening");
      router.push(signup + "?intro=1", { scroll: false });
    });
  }

  function dismiss() {
    if (saving) return;
    setLanguageMenuOpen(false);
    startTransition(() => {
      setView("closed");
      router.replace(home, { scroll: false });
    });
  }

  return <DrawerControls.Provider value={{ dismiss, saving, setSaving, signup, openSignup, language, setLanguage, languageMenuOpen, setLanguageMenuOpen }}>
    {landing}
    {accountRoute && !ready && <div hidden>{children}</div>}
    <Drawer isOpen={view !== "closed" && ready && !chooserOpen} onClose={dismiss} placement="right" backdrop="blur"
      isDismissable={!saving} isKeyboardDismissDisabled={saving}
      hideCloseButton classNames={{ wrapper: styles.drawerFrame, base: styles.drawer, backdrop: styles.drawerBackdrop }}>
      <DrawerContent aria-label={introOpen || view === "opening" ? "Nice Jobs introduction" : segment === "login" ? "Sign in" : "Create account"}>
        {view === "opening" ? <PendingIntroduction /> : children}
      </DrawerContent>
    </Drawer>
    {!accountRoute && children}
  </DrawerControls.Provider>;
}
