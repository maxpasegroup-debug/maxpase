"use client";

import { Form as HeroForm } from "@heroui/form";
import type { ComponentProps } from "react";
import { CsrfField } from "./csrf";

export type FormProps = ComponentProps<typeof HeroForm> & Pick<ComponentProps<"form">, "hidden" | "onResetCapture">;

export function Form({ action, method, children, className, ...props }: FormProps) {
  const serverAction = typeof action === "function";
  return <HeroForm {...props} action={action} method={serverAction ? undefined : method}
    className={[props.hidden ? "hidden" : "block", "items-stretch gap-0", className].filter(Boolean).join(" ")} validationBehavior="native">
    {(serverAction || method?.toLowerCase() === "post") && <CsrfField />}
    {children}
  </HeroForm>;
}
