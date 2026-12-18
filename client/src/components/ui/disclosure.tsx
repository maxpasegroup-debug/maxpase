"use client";

import { Accordion, AccordionItem } from "@heroui/accordion";
import { ChevronDown } from "lucide-react";
import { useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { reducedMotionQuery } from "./view-motion";
import styles from "./disclosure.module.css";

const itemClasses = {
  base: styles.panel, heading: styles.heading, trigger: styles.trigger, titleWrapper: styles.label,
  title: styles.title, indicator: styles.indicator, startContent: styles.leading, content: styles.body,
};

function subscribeMotion(update: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
}

export function DisclosureGroup({ className, ...props }: ComponentProps<typeof Accordion>) {
  const reduceMotion = useSyncExternalStore(subscribeMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);
  return <Accordion {...props} className={[styles.group, className].filter(Boolean).join(" ")} showDivider={false}
    disableAnimation={reduceMotion} disableIndicatorAnimation itemClasses={itemClasses}/>;
}

export function Disclosure({ title, textValue, children, icon, defaultOpen, className, id }: {
  title: ReactNode; textValue?: string; children: ReactNode; icon?: ReactNode; defaultOpen?: boolean; className?: string; id?: string;
}) {
  const [expanded, setExpanded] = useState(Boolean(defaultOpen));
  return <DisclosureGroup id={id} className={className} keepContentMounted
    selectedKeys={expanded ? ["content"] : []}
    onSelectionChange={keys => setExpanded(keys === "all" || keys.has("content"))}>
    <AccordionItem key="content" title={title} textValue={textValue ?? (typeof title === "string" ? title : undefined)}
      startContent={icon} indicator={<ChevronDown size={16} aria-hidden="true"/>}>
      <div inert={!expanded} aria-hidden={!expanded}>{children}</div>
    </AccordionItem>
  </DisclosureGroup>;
}
