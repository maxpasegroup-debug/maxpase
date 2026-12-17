"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLaunchReady } from "@client/components/ui/app-motion";

export function ApplicationFragment({ reference }: { reference: string }) {
  const ready = useLaunchReady();
  useEffect(() => {
    if (!ready) return;
    function openSection() {
      const id = window.location.hash.slice(1);
      if (!id.startsWith("application-")) return;
      const target = document.getElementById(id);
      if (!target || !target.hasAttribute("tabindex")) return;
      const disclosure = target.closest("details");
      if (disclosure) disclosure.open = true;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "instant" });
    }
    openSection();
    window.addEventListener("hashchange", openSection);
    return () => window.removeEventListener("hashchange", openSection);
  }, [ready, reference]);
  return null;
}

// The offer worker can activate a placement while the participant is viewing the record.
export function PendingJobAssignment() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !document.activeElement?.closest("form")) router.refresh();
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
