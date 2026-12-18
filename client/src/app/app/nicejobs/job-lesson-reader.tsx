"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CheckCircle2, ChevronDown, LockKeyhole } from "lucide-react";
import { useCsrf } from "@client/components/ui/csrf";
import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { saveAdvisorTraining } from "@server/view-actions/ssr-function";
import styles from "./job-levels.module.css";

// A fragment from an old bookmark is only visible in the browser.
export function LegacyLessonAnchor({ href }: { href: string }) {
  useEffect(() => {
    if (window.location.hash === "#job-lessons") window.location.replace(href);
  }, [href]);
  return null;
}

function useLessonAction() {
  const csrf = useCsrf();
  const [error, setError] = useState("");
  const save = useCallback(async (operation: string, cycle: number, fields: Record<string, string>) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...fields, operation, cycle: String(cycle), _csrf: csrf })) form.set(key, value);
    try {
      const result = await saveAdvisorTraining({}, form);
      setError(result.error ?? "");
      return !!result.message;
    } catch {
      setError("We couldn’t save your progress. Check your connection and try again.");
      return false;
    }
  }, [csrf]);
  return { save, error };
}

export function JobLesson({ id, cycle, title, open, children }: {
  id: string; cycle?: number; title: ReactNode; open: boolean; children: ReactNode;
}) {
  const { save, error } = useLessonAction();
  const recorded = useRef(false);
  const visit = useCallback(() => {
    if (recorded.current || cycle === undefined) return;
    recorded.current = true;
    void save("visit", cycle, { id });
  }, [cycle, id, save]);
  // A deep link can open a lesson before React has attached the toggle handler.
  useEffect(() => { if (open) visit(); }, [open, visit]);
  return <details className={styles.lesson} id={"lesson-" + id} open={open} onToggle={event => {
    if (event.currentTarget.open) visit();
    else recorded.current = false;
  }}>
    <summary><BookOpen size={18} aria-hidden/><span>{title}</span><ChevronDown size={16} aria-hidden/></summary>
    <div>{error && <Feedback tone="warning">{error}</Feedback>}{children}</div>
  </details>;
}

export function LockedLesson({ id, title, previous }: { id: string; title: string; previous: number }) {
  return <div className={styles.lesson + " " + styles.lockedLesson} id={"lesson-" + id} aria-disabled="true">
    <LockKeyhole size={17} aria-hidden/>
    <span>{title}<small>Complete lesson {previous} to unlock</small></span>
    <strong>Locked</strong>
  </div>;
}

export function TimedLessonList({ lessons, cycle }: {
  lessons: { id: string; title: string; href: string }[]; cycle: number;
}) {
  const router = useRouter();
  const { save, error } = useLessonAction();
  const [opening, setOpening] = useState<string>();
  const pending = useRef(false);
  return <>
    {lessons.map(({ id, title, href }, index) => {
      if (index > 0) return <LockedLesson key={id} id={id} title={title} previous={index}/>;
      return <div key={id} className={styles.lesson} id={"lesson-" + id}>
        <Button type="button" variant="light" className={styles.openLesson} isDisabled={!!opening}
          isLoading={opening === id} onPress={async () => {
            if (pending.current) return;
            pending.current = true;
            setOpening(id);
            if (await save("openTimedLesson", cycle, { id })) {
              router.replace(href);
              router.refresh();
            } else {
              pending.current = false;
              setOpening(undefined);
            }
          }}>
          <BookOpen size={18} aria-hidden/><span>{title}</span>
          <ChevronDown size={16} aria-hidden/>
        </Button>
      </div>;
    })}
    {error && <Feedback tone="danger">{error}</Feedback>}
  </>;
}

export function LessonButton({ id, cycle }: { id: string; cycle: number }) {
  const { save, error } = useLessonAction();
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return <div>
    <Button type="button" color="primary" isLoading={busy} isDisabled={busy} onPress={async () => {
      setBusy(true);
      try {
        if (await save("completeReading", cycle, { id })) router.refresh();
      } finally { setBusy(false); }
    }}><CheckCircle2 size={16} aria-hidden/>Mark complete</Button>
    {error && <Feedback tone="danger">{error}</Feedback>}
  </div>;
}

export function StudyRefresh({ deadline, awaitingReview }: { deadline?: number; awaitingReview: boolean }) {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (!deadline) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) router.refresh();
      else timer = setTimeout(check, Math.min(remaining + 250, 86_400_000));
    };
    check();
    // Returning from another device should also pick up reading and level credits.
    let lastRefresh = 0;
    const onFocus = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 2000) return;
      lastRefresh = Date.now();
      router.refresh();
    };
    // Poll while the next lesson depends on a review. Leave open drafts alone.
    const reviewTimer = awaitingReview ? setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000) : undefined;
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearTimeout(timer);
      clearInterval(reviewTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [deadline, awaitingReview, router]);
  return null;
}
