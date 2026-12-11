"use client";
import { HiddenField } from "./hidden-field";
import { fieldError } from "@client/components/ui/feedback";

import { Select, SelectItem } from "@heroui/select";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Choice = { label: string; value?: string; disabled?: boolean; lang?: string };
type ChoiceValue = string | readonly string[];
type ChoiceFieldProps = {
  options: readonly Choice[];
  label?: ReactNode;
  "aria-label"?: string;
  name?: string;
  className?: string;
  optionClassName?: string;
  placeholder?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  value?: ChoiceValue;
  defaultValue?: ChoiceValue;
  onValueChange?: (value: string, values: string[]) => void;
};

const valueOf = (option: Choice) => option.value ?? option.label;

export function ChoiceField({ options, label, name, value, defaultValue, onValueChange, multiple = false,
  required, disabled, placeholder, open: controlledOpen, onOpenChange, className, optionClassName, "aria-label": ariaLabel }: ChoiceFieldProps) {
  const root = useRef<HTMLDivElement>(null);
  const restoreOptionFocus = useRef(Boolean(controlledOpen));
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  function setOpen(next: boolean) {
    if (controlledOpen === undefined) setLocalOpen(next);
    onOpenChange?.(next);
  }
  const [picked, setPicked] = useState<ChoiceValue>();
  const [portal, setPortal] = useState<HTMLElement>();
  const initial = value ?? picked ?? defaultValue;
  const first = options.find(option => !option.disabled);
  const empty = options.find(option => valueOf(option) === "");
  const choices = options.filter(option => valueOf(option) !== "" || (!multiple && !option.disabled));
  const available = new Set(choices.map(valueOf));
  const fallback = !placeholder && !multiple && first ? [valueOf(first)] : [];
  let selected = fallback;
  if (typeof initial === "string") {
    if (initial === "") selected = [];
    else if (available.has(initial)) selected = [initial];
  } else if (initial) {
    const requested = new Set(initial);
    selected = choices.filter(option => !option.disabled && requested.has(valueOf(option))).map(valueOf);
  }
  // HeroUI reserves an empty key for its placeholder. A clearable filter also needs
  // an actual “All” option in the open list, distinct from the other choices.
  let emptyKey = "__empty__";
  while (available.has(emptyKey)) emptyKey += "_";
  const keys = selected.filter(Boolean);
  // HeroUI switches its native form control to a comma-joined input above 300 items.
  const large = choices.length > 300;

  useEffect(() => {
    const form = root.current?.closest("form");
    const reset = () => setPicked(undefined);
    form?.addEventListener("reset", reset);
    setPortal(root.current?.closest<HTMLElement>('[role="dialog"],dialog') ?? document.body);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  return <div ref={root} className="nj-choice-field" onFocusCapture={event => {
    // A menu restored after a route transition initially focuses its popover.
    // Return focus to an option so arrow keys and Enter work immediately.
    if (!restoreOptionFocus.current || !event.target.matches('[role="dialog"]')) return;
    const option = event.target.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
      ?? event.target.querySelector<HTMLElement>('[role="option"]:not([aria-disabled="true"])');
    if (option) {
      restoreOptionFocus.current = false;
      option.focus({ preventScroll: true });
    }
  }} onKeyDownCapture={event => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    root.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.focus();
  }}>
    <Select errorMessage={fieldError} isOpen={open && Boolean(portal)} onOpenChange={setOpen} label={label} aria-label={ariaLabel} labelPlacement="outside" variant="bordered"
      name={multiple ? undefined : name} isRequired={required} isDisabled={disabled}
      selectionMode={multiple ? "multiple" : "single"} disallowEmptySelection={!multiple}
      placeholder={placeholder ?? empty?.label ?? "Select"} selectedKeys={keys}
      disabledKeys={choices.filter(option => option.disabled).map(valueOf)}
      classNames={{ trigger: ["nj-choice-trigger", className].filter(Boolean).join(" "), value: "nj-choice-value" }}
      popoverProps={{ portalContainer: portal, classNames: { content: "nj-choice-popover" } }}
      listboxProps={{ itemClasses: { base: ["nj-choice-option", optionClassName].filter(Boolean).join(" ") } }}
      onSelectionChange={selection => {
        const values = choices.filter(option => !option.disabled && (selection === "all" || selection.has(valueOf(option) || emptyKey))).map(valueOf);
        const next = values[0] ?? "";
        setPicked(multiple ? values : next);
        onValueChange?.(next, values);
      }}>
      {choices.map(option => <SelectItem key={valueOf(option) || emptyKey} textValue={option.label}>
        <span lang={option.lang}>{option.label}</span>
      </SelectItem>)}
    </Select>
    {multiple && name && selected.map(key => <HiddenField key={key} name={name} value={key} disabled={disabled} />)}
    {large && required && <input className="nj-choice-validation" aria-hidden="true" tabIndex={-1}
      required disabled={disabled} value={keys.length ? "selected" : ""} onChange={() => {}}
      onInvalid={() => root.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.focus()} />}
  </div>;
}
