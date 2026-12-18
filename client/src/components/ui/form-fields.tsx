"use client";
import { fieldError } from "@client/components/ui/feedback";
import type { ComponentProps } from "react";

import { Input, Textarea, type InputProps, type TextAreaProps } from "@heroui/input";

type FieldProps = Omit<InputProps, "value" | "defaultValue"> & {
  value?: string | number;
  defaultValue?: string | number;
};
const slots = { inputWrapper: "nj-field-frame", input: "nj-field-input" };

// A separate label lets consent text include independently focusable policy links.
export function NativeCheckbox(props: Omit<ComponentProps<"input">, "type">) {
  return <input {...props} type="checkbox" />;
}

export function NativeFileInput(props: Omit<ComponentProps<"input">, "type" | "value" | "defaultValue">) {
  return <input {...props} type="file" />;
}

export function NativeSelect(props: ComponentProps<"select">) {
  return <select {...props} />;
}

export function TextField({ value, defaultValue, ...props }: FieldProps) {
  return <Input errorMessage={fieldError} variant="bordered" labelPlacement="outside-top" classNames={slots} {...props}
    value={value == null ? undefined : String(value)} defaultValue={defaultValue == null ? undefined : String(defaultValue)} />;
}

export function TextAreaField(props: TextAreaProps) {
  return <Textarea errorMessage={fieldError} variant="bordered" labelPlacement="outside-top" classNames={slots} {...props} />;
}

export { CodeSlots as SixDigitField } from "./code-slots";
