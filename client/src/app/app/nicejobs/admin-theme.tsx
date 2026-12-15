"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useWorkspaceAppearanceControls } from "@client/components/ui/appearance";
import shell from "./director-shell.module.css";

type Theme = "light" | "dark";
const preference = "nicejobs.admin.theme";
const AdminTheme = createContext<{ theme: Theme; toggle: () => void } | null>(null);

function saveThemeCookie(theme: Theme) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${preference}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function AdminThemeProvider({ savedTheme, children }: { savedTheme?: string; children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(savedTheme === "light" ? "light" : "dark");
  useWorkspaceAppearanceControls(theme);
  useLayoutEffect(() => {
    if (savedTheme === "light" || savedTheme === "dark") return;
    try {
      const previous = localStorage.getItem(preference);
      if (previous === "light" || previous === "dark") {
        setTheme(previous);
        saveThemeCookie(previous);
      }
    } catch { /* Browser storage is optional. */ }
  }, [savedTheme]);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try { saveThemeCookie(next); } catch { /* The current page can still switch themes. */ }
    try { localStorage.setItem(preference, next); } catch { /* Browser storage is optional. */ }
  }

  return <AdminTheme.Provider value={{ theme, toggle }}>
    <div className={shell.adminRoute} data-admin-theme={theme}>{children}</div>
  </AdminTheme.Provider>;
}

export function useAdminTheme() {
  const value = useContext(AdminTheme);
  if (!value) throw new Error("The admin workspace requires its theme provider.");
  return value;
}
