"use client";

import { AccordionItem } from "@client/components/ui/primitives";
import { DisclosureGroup } from "@client/components/ui/disclosure";
import { ChevronDown } from "lucide-react";
import styles from "./landing.module.css";

export function Faq({ questions }: { questions: readonly { question: string; answer: string }[] }) {
  return <DisclosureGroup className={styles.answers} selectionMode="multiple">
    {questions.map(({ question, answer }) => (
      <AccordionItem key={question} title={question} HeadingComponent="h3" indicator={<ChevronDown size={16} aria-hidden="true"/>}>
        <p>{answer}</p>
      </AccordionItem>
    ))}
  </DisclosureGroup>;
}
