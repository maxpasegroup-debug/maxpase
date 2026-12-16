import type { Metadata } from "next";
import { csrfToken } from "@server/services/security/csrf";
import { cookies } from "next/headers";
import { AppearanceProvider } from "../components/ui/appearance";
import "./hero-ui.css";
import { UIProvider } from "../components/ui/provider";
import "./globals.css";
import "./aira-family-theme.css";
import "./nicejobs-theme.css";
import { AppMotion } from "../components/ui/app-motion";

export const metadata: Metadata = {
  title: "Nice Jobs",
  icons: { icon: "/favicon.ico", apple: "/images/nicejobs-open-door-mark.png" },
  description:
    "Explore approved opportunities and learn through practice with Nice Jobs.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const jar = await cookies();
  const value = jar.get("nicejobs-appearance")?.value;
  const preference =
    value === "light" || value === "dark" || value === "dismissed"
      ? value
      : null;
  return (
    <html lang="en" className={preference === "dark" ? "dark" : "light"}>
      <body>
        <UIProvider csrf={csrfToken(jar)}>
          <AppMotion>
            <AppearanceProvider initialPreference={preference}>
              {children}
            </AppearanceProvider>
          </AppMotion>
        </UIProvider>
      </body>
    </html>
  );
}
