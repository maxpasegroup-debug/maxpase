"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3 } from "lucide-react";
import styles from "./registration.module.css";

export function RegistrationCountdown({ dueAt, serverTime }: { dueAt: number; serverTime: number }) {
  const router = useRouter();
  const initialMs = Math.max(0, dueAt - serverTime);
  const [seconds, setSeconds] = useState(Math.ceil(initialMs / 1000));

  useEffect(() => {
    // Use elapsed time so a participant's device clock can differ from the server's.
    const ends = performance.now() + initialMs;
    let lastRefresh = -Infinity;
    function tick() {
      const now = performance.now();
      const remaining = Math.max(0, Math.ceil((ends - now) / 1000));
      setSeconds(remaining);
      if (remaining === 0 && !document.hidden && now - lastRefresh >= 5_000) {
        lastRefresh = now;
        router.refresh();
      }
    }
    const onVisible = () => { if (!document.hidden) router.refresh(); };
    tick();
    const timer = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initialMs, router]);

  return <div className={styles.countdown}>
    <div><h3>Automatic approval</h3>
      <p>{seconds ? "Registration is complete. Your dashboard will be available when the timer ends." : "Checking your registration status…"}</p>
    </div>
    <span className={styles.clock} role="timer" aria-label="Time until automatic approval">
      <Clock3 size={18} aria-hidden="true"/>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  </div>;
}
