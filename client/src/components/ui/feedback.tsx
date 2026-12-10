"use client";

import { Alert } from "@heroui/alert";
import styles from "./feedback.module.css";
import { addToast } from "@heroui/toast";
import { useEffect, useRef, type ReactNode } from "react";

export function Feedback({ children, tone = "primary", toast = false, className }: {
  children: ReactNode; tone?: "primary" | "danger" | "success" | "warning"; toast?: boolean; className?: string;
}) {
  const text = toast && typeof children === "string" ? children : "";
  const base = `${styles.feedback} ${styles[tone]}`;
  const previous = useRef("");
  useEffect(() => {
    if (text && text !== previous.current) addToast({
      title: text, color: tone, classNames: { base, title: styles.text, icon: styles.icon }, timeout: 6000,
    });
    previous.current = text;
  }, [text, tone, base]);
  const alert = <Alert role={tone === "danger" ? "alert" : "status"} color={tone} variant="flat"
    className={className} classNames={{ base, iconWrapper: styles.icon, description: styles.text }} description={children} />;
  return text ? <noscript>{alert}</noscript> : alert;
}

export function fieldError({ validationErrors }: { validationErrors: string[] }) {
  const message = validationErrors.join(" ");
  return message ? <Feedback tone="danger">{message}</Feedback> : null;
}
