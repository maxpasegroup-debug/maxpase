import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import styles from "../../../jobs-ui/account.module.css";

export default function LoadingSignup() {
  return <div className={styles.drawerLoading}><ResponseSkeleton label="Loading signup…" /></div>;
}
