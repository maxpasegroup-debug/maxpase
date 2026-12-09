import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import styles from "./admin-nav-link.module.css";

export function AdminNavLink({ href, back = false, prefetch, children }: { href: string; back?: boolean; prefetch?: boolean; children: ReactNode }) {
  return <Link href={href} prefetch={prefetch} className={styles.link}>
    {back && <ArrowLeft size={16} aria-hidden="true"/>}{children}{!back && <ArrowRight size={16} aria-hidden="true"/>}
  </Link>;
}
