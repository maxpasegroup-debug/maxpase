import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { WorkspaceCsrf } from "@client/components/ui/csrf";
import { AdminThemeProvider } from "@client/app/app/nicejobs/admin-theme";
import { csrfToken } from "@server/services/security/csrf";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  return <WorkspaceCsrf token={csrfToken(jar, "admin")}>
    <AdminThemeProvider savedTheme={jar.get("nicejobs.admin.theme")?.value}>{children}</AdminThemeProvider>
  </WorkspaceCsrf>;
}
