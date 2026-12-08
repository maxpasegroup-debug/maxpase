"use client";

import { PageRecovery } from "@client/components/ui/page-recovery";

export default function RegistrationError() {
  return <PageRecovery title="Registration couldn’t load" message="Try again to reopen your registration." actionLabel="Try again"/>;
}
