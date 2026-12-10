"use client";

import type { ButtonProps } from "@heroui/button";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { PendingLabel } from "./pending-label";
import { Button } from "./primitives";

type SubmitButtonProps = Omit<ButtonProps, "type" | "isLoading"> & {
  pending?: boolean;
  pendingLabel?: ReactNode;
};

export function SubmitButton({ children, pending: explicitPending, pendingLabel, isDisabled, ...props }: SubmitButtonProps) {
  const form = useFormStatus();
  const pending = explicitPending ?? form.pending;
  return <Button {...props} type="submit" isDisabled={isDisabled || pending} aria-busy={pending}>
    {pending ? <PendingLabel>{pendingLabel ?? children}</PendingLabel> : children}
  </Button>;
}
