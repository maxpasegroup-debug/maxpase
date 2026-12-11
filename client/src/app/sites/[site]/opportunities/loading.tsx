import { OpportunitiesSkeleton } from "@client/components/ui/loading-skeleton";

import styles from "@client/app/sites/jobs-ui/public-opportunities.module.css";

export default function Loading() {
  return <main className={styles.page}><OpportunitiesSkeleton label="Loading opportunities" /></main>;
}
