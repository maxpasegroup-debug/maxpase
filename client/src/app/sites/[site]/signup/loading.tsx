import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import styles from "../../jobs-ui/registration-workflow.module.css";

export default function LoadingRegistration() {
  return <main className={styles.page}><div className={styles.content}><div className={styles.card}>
    <ResponseSkeleton label="Loading registration…"/>
  </div></div></main>;
}
