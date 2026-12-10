import { PageRecovery } from "@client/components/ui/page-recovery";

export default function NotFound() {
  return <PageRecovery title="Page not found" message="This link may have moved or expired." href="/sites/jobs" actionLabel="Go to NiceJobs home"/>;
}
