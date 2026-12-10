"use client";
import { useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@client/components/ui/primitives";
import { LinkButton } from "@client/components/ui/link-button";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./overview-progress.module.css";

const calendar = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const months = Array.from({ length: 12 }, (_, index) => calendar.format(new Date(Date.UTC(2000, index, 1))));
export function OverviewMonthPicker({ base, view, current, selected, label }: { base: string; view: string; current: string; selected: string; label: string }) {
  const selectedYear = Number(selected.slice(0, 4));
  const [year, setYear] = useState(selectedYear);
  const [open, setOpen] = useState(false);
  return <Popover placement="bottom-end" isOpen={open} onOpenChange={value => { if (value) setYear(selectedYear); setOpen(value); }}>
    <PopoverTrigger>
      <Button size="sm" variant="bordered" className={styles.monthButton} startContent={<CalendarDays size={16} />}
        endContent={<ChevronDown size={15} />} aria-label={`Change month, ${label}`}>{label}</Button>
    </PopoverTrigger>
    <PopoverContent aria-label="Choose month" className={styles.months}>
      <div className={styles.year}>
        <Button isIconOnly size="sm" variant="light" aria-label="Previous year" isDisabled={year <= 1900} onPress={() => setYear(year - 1)}><ChevronLeft size={16}/></Button>
        <strong aria-live="polite">{year}</strong>
        <Button isIconOnly size="sm" variant="light" aria-label="Next year" isDisabled={year >= Number(current.slice(0, 4))} onPress={() => setYear(year + 1)}><ChevronRight size={16}/></Button>
      </div>
      <div className={styles.monthGrid}>{months.map((name, index) => {
        const month = year + "-" + String(index + 1).padStart(2, "0");
        return <LinkButton key={month} size="sm" variant="light" href={base + "?" + new URLSearchParams({ view, month })}
          aria-label={name + " " + year} aria-current={month === selected ? "date" : undefined}
          isDisabled={month > current} onNavigate={() => setOpen(false)}>{name}</LinkButton>;
      })}</div>
      {selected !== current && <LinkButton size="sm" variant="flat" href={base + "?" + new URLSearchParams({ view, month: current })}
        onNavigate={() => setOpen(false)}>This month</LinkButton>}
    </PopoverContent>
  </Popover>;
}
