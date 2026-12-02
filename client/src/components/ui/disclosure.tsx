"use client";

import { Accordion, AccordionItem } from "@heroui/accordion";
import { useState, type ReactNode } from "react";

export function Disclosure({ title, children, defaultOpen, className, id }: {
  title: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string; id?: string;
}) {
  const [expanded, setExpanded] = useState(Boolean(defaultOpen));
  return <Accordion id={id} className={className} keepContentMounted
    selectedKeys={expanded ? ["content"] : []}
    onSelectionChange={keys => setExpanded(keys === "all" || keys.has("content"))}>
    <AccordionItem key="content" title={title} classNames={{ trigger: "nj-disclosure-trigger" }}>
      <div inert={!expanded}>{children}</div>
    </AccordionItem>
  </Accordion>;
}
