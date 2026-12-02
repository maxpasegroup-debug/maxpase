"use client";

import { Button, type ButtonProps } from "@heroui/button";
import { navigationHref } from "@server/services/security/urls";
import Link, { type LinkProps } from "next/link";

type LinkButtonProps = ButtonProps & Pick<LinkProps, "prefetch" | "onNavigate" | "scroll" | "replace"> & { href: string };

export function LinkButton({ href, ...props }: LinkButtonProps) {
  const destination = navigationHref(href);
  if (!destination) return <Button {...props} isDisabled />;
  return <Button as={Link} {...props} href={destination} />;
}
