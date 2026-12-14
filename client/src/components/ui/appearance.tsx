"use client";

import { Button } from "@heroui/button";
import { Switch } from "@heroui/switch";
import { Modal, ModalContent, ModalHeader } from "@heroui/modal";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Moon, Sun, SunMoon, X } from "lucide-react";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useLaunchReady } from "./app-motion";
import styles from "./appearance.module.css";
import themeSwitch from "./header-theme-switch.module.css";

type Mode = "light" | "dark";
type Preference = Mode | "dismissed";
const AppearanceContext = createContext<{
  mode: Mode;
  chooserOpen: boolean;
  setWorkspaceControls: (active: boolean) => void;
  open: () => void;
  select: (mode: Mode) => void;
} | null>(null);

export function useAppearanceMode() {
  return useContext(AppearanceContext)?.mode ?? "light";
}

export function useAppearanceChooserOpen() {
  return useContext(AppearanceContext)?.chooserOpen ?? false;
}

/** Workspaces with their own theme switch can handle first-visit appearance locally. */
export function useWorkspaceAppearanceControls(mode: Mode) {
  const register = useContext(AppearanceContext)?.setWorkspaceControls;
  useLayoutEffect(() => {
    register?.(true);
    return () => register?.(false);
  }, [register]);
  // Portaled menus and dialogs need the same theme as the workspace.
  useLayoutEffect(() => {
    const classes = document.documentElement.classList;
    const previous = classes.contains("dark") ? "dark" : "light";
    classes.replace(previous, mode);
    return () => { classes.replace(mode, previous); };
  }, [mode]);
}

export function AppearanceButton() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) return null;
  return <Button variant="light" className={styles.trigger} onPress={appearance.open} aria-haspopup="dialog"><SunMoon size={17} aria-hidden="true" />Appearance</Button>;
}

export function AppearanceSwitch() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) return null;
  return <Switch aria-label="Dark mode" title="Dark mode" color="secondary"
    classNames={{ base: styles.headerSwitch, wrapper: styles.switchTrack, label: "sr-only" }}
    isSelected={appearance.mode === "dark"} onValueChange={dark => appearance.select(dark ? "dark" : "light")}
    thumbIcon={({ isSelected }) => isSelected ? <Moon size={13} aria-hidden="true" /> : <Sun size={13} aria-hidden="true" />}
  >Dark mode</Switch>;
}

/* From Uiverse.io by andrew-demchenk0 - https://uiverse.io/andrew-demchenk0/honest-stingray-90
   MIT License, Copyright (c) andrew-demchenk0 (A) */
export function HeaderThemeSwitch({ label }: { label: string }) {
  const appearance = useContext(AppearanceContext);
  if (!appearance) return null;

  return <label className={themeSwitch.control} title={label}>
    <input type="checkbox" role="switch" aria-label={label}
      checked={appearance.mode === "dark"}
      onChange={event => appearance.select(event.currentTarget.checked ? "dark" : "light")} />
    <span className={themeSwitch.track} aria-hidden="true">
      <svg className={themeSwitch.sun} viewBox="0 0 24 24" fill="#ffd43b" focusable="false">
        <circle r="5" cy="12" cx="12" />
        <path d="m21 13h-1a1 1 0 0 1 0-2h1a1 1 0 0 1 0 2zm-17 0h-1a1 1 0 0 1 0-2h1a1 1 0 0 1 0 2zm13.66-5.66a1 1 0 0 1 -.66-.29 1 1 0 0 1 0-1.41l.71-.71a1 1 0 1 1 1.41 1.41l-.71.71a1 1 0 0 1 -.75.29zm-12.02 12.02a1 1 0 0 1 -.71-.29 1 1 0 0 1 0-1.41l.71-.66a1 1 0 0 1 1.41 1.41l-.71.71a1 1 0 0 1 -.7.24zm6.36-14.36a1 1 0 0 1 -1-1v-1a1 1 0 0 1 2 0v1a1 1 0 0 1 -1 1zm0 17a1 1 0 0 1 -1-1v-1a1 1 0 0 1 2 0v1a1 1 0 0 1 -1 1zm-5.66-14.66a1 1 0 0 1 -.7-.29l-.71-.71a1 1 0 0 1 1.41-1.41l.71.71a1 1 0 0 1 0 1.41 1 1 0 0 1 -.71.29zm12.02 12.02a1 1 0 0 1 -.7-.29l-.66-.71a1 1 0 0 1 1.36-1.36l.71.71a1 1 0 0 1 0 1.41 1 1 0 0 1 -.71.24z" />
      </svg>
      <svg className={themeSwitch.moon} viewBox="0 0 384 512" fill="#73c0fc" focusable="false">
        <path d="m223.5 32c-123.5 0-223.5 100.3-223.5 224s100 224 223.5 224c60.6 0 115.5-24.2 155.8-63.4 5-4.9 6.3-12.5 3.1-18.7s-10.1-9.7-17-8.5c-9.8 1.7-19.8 2.6-30.1 2.6-96.9 0-175.5-78.8-175.5-176 0-65.8 36-123.1 89.3-153.3 6.1-3.5 9.2-10.5 7.7-17.3s-7.3-11.9-14.3-12.5c-6.3-.5-12.6-.8-19-.8z" />
      </svg>
    </span>
  </label>;
}

function DayNightSwitch({ dark, select }: { dark: boolean; select: (mode: Mode) => void }) {
  const reduced = useReducedMotion();
  return <div className={styles.scene} data-mode={dark ? "dark" : "light"}>
    <Switch aria-label="Dark mode" isSelected={dark} disableAnimation
    onValueChange={selected => select(selected ? "dark" : "light")}
    classNames={{ base: styles.sceneSwitch, wrapper: styles.sky, thumb: styles.travel, label: "sr-only" }}
    thumbIcon={() => <motion.span aria-hidden="true" className={styles.carrier} initial={false}
      animate={{ x: dark ? "100%" : "0%" }}
      transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 245, damping: 23 }}>
      <motion.span className={styles.orb} initial={false} animate={{ rotate: dark ? 9 : -8 }}
        transition={{ duration: reduced ? 0 : 0.42 }}>
        <span className={styles.face}><i /><i /><span /></span>
      </motion.span>
    </motion.span>}>Dark mode</Switch>
    <div className={styles.modes} aria-hidden="true"><span>Light mode</span><span>Dark mode</span></div>
  </div>;
}

export function AppearanceProvider({ children, initialPreference }: { children: ReactNode; initialPreference: Preference | null }) {
  const ready = useLaunchReady();
  const [preference, setPreference] = useState(initialPreference);
  const [open, setOpen] = useState(initialPreference === null);

  const [workspaceControls, setWorkspaceControls] = useState(false);
  const chooserOpen = open && !workspaceControls;
  const dark = preference === "dark";

  function savePreference(selection?: Mode) {
    const next = selection ?? preference ?? "dismissed";
    if (selection) {
      document.documentElement.classList.remove("light", "dark");
      document.documentElement.classList.add(selection);
    }
    if (next !== preference) {
      const lifetime = next === "dismissed" ? "" : "; Max-Age=31536000";
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `nicejobs-appearance=${next}; Path=/; SameSite=Lax${lifetime}${secure}`;
      setPreference(next);
    }
  }

  function close() {
    savePreference();
    setOpen(false);
  }

  return <AppearanceContext.Provider value={{ chooserOpen, setWorkspaceControls, mode: preference === "dark" ? "dark" : "light", open: () => setOpen(true), select: savePreference }}>
    {children}
    <Modal isOpen={ready && chooserOpen} onClose={close} hideCloseButton backdrop="blur" placement="center">
      <ModalContent className={styles.dialog}>
        <div className={styles.panel}>
          <header className={styles.header}>
            <ModalHeader as="h2">Choose your appearance</ModalHeader>
            <Button isIconOnly variant="light" aria-label="Close appearance chooser" onPress={close} className={styles.close}><X size={21} aria-hidden="true" /></Button>
          </header>
          <div className={styles.controls}>
            <DayNightSwitch dark={dark} select={savePreference} />
            <Button type="button" radius="full" disableAnimation className={styles.done}
              startContent={<Check size={17} strokeWidth={2.4} aria-hidden="true" />} onPress={() => {
              savePreference(dark ? "dark" : "light");
              setOpen(false);
            }}>Done</Button>
          </div>
        </div>
      </ModalContent>
    </Modal>
  </AppearanceContext.Provider>;
}
