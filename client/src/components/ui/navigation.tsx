"use client";

import { Link as HeroLink, type LinkProps as HeroLinkProps } from "@heroui/link";
import NextLink, { type LinkProps } from "next/link";
import type { ComponentProps } from "react";
import { navigationHref } from "@server/services/security/urls";

type AnchorProps = HeroLinkProps & Pick<ComponentProps<"a">, "download" | "ref">;
type NavigationProps = AnchorProps & Pick<LinkProps, "prefetch" | "scroll" | "replace" | "onNavigate">;

export function Anchor({ href, target, rel, isDisabled, ...props }: AnchorProps) {
  const destination = navigationHref(href);
  return <HeroLink {...props} href={destination} isDisabled={isDisabled || !destination} target={target}
    rel={rel ?? (target === "_blank" ? "noopener noreferrer" : undefined)} />;
}

export function Link({ href, prefetch, scroll, replace, onNavigate, ...props }: NavigationProps) {
  const destination = navigationHref(href);
  if (!destination || !destination.startsWith("/") || props.download != null || props.target === "_blank") {
    return <Anchor {...props} href={destination} />;
  }
  return <HeroLink {...props} as={NextLink} href={destination} prefetch={prefetch} scroll={scroll} replace={replace} onNavigate={onNavigate} />;
}
