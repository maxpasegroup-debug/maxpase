"use client";
import { SixDigitField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "./account.module.css";

export function PinField({ name = "pin", label = "Six-digit PIN", labelAction, onChange, value, required = true, error, autoComplete = "current-password" }: { name?: string; label?: string; labelAction?: ReactNode; onChange?: (value: string) => void; value?: string; required?: boolean; error?: string; autoComplete?: "current-password" | "new-password" }) {
  const [visible, setVisible] = useState(false);
  return <div className={labelAction ? `${styles.field} ${styles.pinWithAction}` : styles.field}><label htmlFor={`jobs-${name}`}>{label}</label><div className={styles.passwordInput}>
    <SixDigitField id={`jobs-${name}`} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} {...(error ? { isInvalid: true, errorMessage: error } : {})} isRequired={required} onChange={event => onChange?.(event.target.value)} />
    <Button type="button" title={visible ? "Hide PIN" : "Show PIN"} aria-label={(visible ? "Hide " : "Show ") + label} aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</Button>
  </div>{labelAction}</div>;
}
