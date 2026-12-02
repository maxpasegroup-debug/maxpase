"use client";

import type { ButtonProps } from "@heroui/button";
import type { ReactNode } from "react";
import { PendingLabel } from "./pending-label";
import { Button } from "./primitives";

type SubmitButtonProps = Omit<ButtonProps, "type" | "isLoading"> & {
  pending: boolean;
  pendingLabel?: ReactNode;
};

export function SubmitButton({ children, pending, pendingLabel, isDisabled, ...props }: SubmitButtonProps) {
  return <Button {...props} type="submit" isDisabled={isDisabled || pending} aria-busy={pending}>
    {pending ? <PendingLabel>{pendingLabel ?? children}</PendingLabel> : children}
  </Button>;
}
