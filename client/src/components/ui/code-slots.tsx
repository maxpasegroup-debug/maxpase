"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import styles from "./code-slots.module.css";

// Adapted from React Bits Code Slots by David Haz. See code-slots.LICENSE.md.
const length = 6;
const digits = (text: string) => text.replace(/\D/g, "").slice(0, length);
const spring = { type: "spring", duration: 0.3, bounce: 0.2 } as const;

type CodeSlotsProps = {
  id?: string;
  name: string;
  label?: string;
  description?: string;
  errorMessage?: string;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  autoFocus?: boolean;
  autoComplete?: "one-time-code" | "current-password" | "new-password";
  type?: "text" | "password";
  value?: string;
  onValueChange?: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
};

export function CodeSlots({ id, name, label, description, errorMessage, isInvalid, isRequired, isDisabled,
  autoFocus, autoComplete = "one-time-code", type = "text", value, onValueChange, ref }: CodeSlotsProps) {
  const uid = useId();
  const inputId = id ?? uid;
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current!, []);
  const [typed, setTyped] = useState("");
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const reduce = useReducedMotion();
  const code = value ?? typed;
  const helpId = description ? inputId + "-help" : "";
  const errorId = isInvalid && errorMessage ? inputId + "-error" : "";

  // The uncontrolled DOM value can also change through autofill or a form reset.
  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    if (!input || value !== undefined) return;
    setTyped(digits(input.value));
    const reset = () => queueMicrotask(() => {
      const next = digits(input.value);
      setTyped(next);
      onValueChange?.(next);
    });
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [value, onValueChange]);

  function trackSelection(input: HTMLInputElement) {
    setSelection({ start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0 });
  }
  function update(input: HTMLInputElement) {
    const next = digits(input.value);
    if (input.value !== next) {
      const cursor = digits(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
      input.value = next;
      input.setSelectionRange(cursor, cursor);
    }
    if (value === undefined) setTyped(next);
    onValueChange?.(next);
    trackSelection(input);
  }

  return <div className={styles.field}>
    {label && <label htmlFor={inputId}>{label}</label>}
    <div className={styles.row} dir="ltr" data-invalid={isInvalid || undefined}>
      <input ref={inputRef} id={inputId} name={name} type={type} value={value} className={styles.input} data-slot="input"
        inputMode="numeric" autoComplete={autoComplete} pattern="[0-9]{6}" maxLength={length} minLength={length}
        autoFocus={autoFocus} required={isRequired} disabled={isDisabled} spellCheck={false}
        aria-invalid={isInvalid || undefined} aria-describedby={[helpId, errorId].filter(Boolean).join(" ") || undefined}
        onChange={e => update(e.currentTarget)} onSelect={e => trackSelection(e.currentTarget)}
        onFocus={e => { if (value === undefined) setTyped(digits(e.currentTarget.value)); trackSelection(e.currentTarget); }}
        onKeyDown={e => {
          const input = e.currentTarget;
          const start = input.selectionStart;
          if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && input.value.length === length &&
              start !== null && start < length && start === input.selectionEnd) input.setSelectionRange(start, start + 1);
        }}
        onClick={e => {
          if (e.detail !== 1 || e.shiftKey) return;
          const input = e.currentTarget;
          const bounds = input.getBoundingClientRect();
          const index = Math.max(0, Math.min(length - 1, Math.floor((e.clientX - bounds.left) * length / bounds.width)));
          input.setSelectionRange(index, index + 1);
          trackSelection(input);
        }}
        onPaste={e => {
          e.preventDefault();
          const pasted = digits(e.clipboardData.getData("text"));
          if (!pasted) return;
          const input = e.currentTarget;
          const wholeCode = pasted.length === length;
          const start = wholeCode ? 0 : input.selectionStart ?? 0;
          const end = wholeCode ? input.value.length : input.selectionEnd ?? start;
          const inserted = pasted.slice(0, length - input.value.length + end - start);
          input.value = input.value.slice(0, start) + inserted + input.value.slice(end);
          input.setSelectionRange(start + inserted.length, start + inserted.length);
          update(input);
        }}/>
      {Array.from({ length }, (_, index) => {
        const char = code[index];
        const active = index === Math.min(selection.start, length - 1) || (index > selection.start && index < selection.end);
        return <span key={index} aria-hidden="true" className={styles.slot} data-active={active || undefined}>
          <motion.span className={styles.fill} initial={false} animate={{ scale: char ? 1 : 0 }}
            transition={reduce ? { duration: 0 } : spring}/>
          {char ? <motion.span key={type === "password" ? "masked" : char} className={styles.digit}
            initial={reduce ? false : { y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            transition={reduce ? { duration: 0 } : spring}>{type === "password" ? "•" : char}</motion.span>
            : <span className={styles.caret}/>}
        </span>;
      })}
    </div>
    {description && <span id={helpId} className={styles.hint}>{description}</span>}
    {errorId && <span role="alert" id={errorId} className={styles.error}>{errorMessage}</span>}
  </div>;
}
