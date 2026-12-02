"use client";

import { Accordion, AccordionItem } from "@client/components/ui/primitives";
import { reducedMotionQuery } from "@client/components/ui/view-motion";
import { useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./landing.module.css";

function subscribeMotionPreference(update: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
}

export function Faq({ questions }: { questions: readonly { question: string; answer: string }[] }) {
  const reducedMotion = useSyncExternalStore(subscribeMotionPreference, () => window.matchMedia(reducedMotionQuery).matches, () => false);
  return <Accordion disableAnimation={reducedMotion} className={styles.answers} selectionMode="multiple" showDivider={false} disableIndicatorAnimation
    itemClasses={{ base: styles.faqItem, heading: styles.faqHeading, trigger: styles.faqTrigger, title: styles.faqTitle, indicator: styles.faqIndicator, content: styles.faqContent }}>
    {questions.map(({ question, answer }) => (
      <AccordionItem key={question} title={question} HeadingComponent="h3" indicator={<ChevronDown size={20} aria-hidden="true" />}>
        <p>{answer}</p>
      </AccordionItem>
    ))}
  </Accordion>;
}
