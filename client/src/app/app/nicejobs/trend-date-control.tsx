"use client";

import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { trendRangeLabel } from "./trend-range-label";
import styles from "./dashboard-trends.module.css";

type Props = {
  from: string; to: string; today: string; invalid: boolean; hasFilter: boolean;
  base: string; resetHref: string; companyId: string; divisionId: string | null; opportunity?: string;
};

export function TrendDateControl({ from, to, today, invalid, hasFilter, base, resetHref, companyId, divisionId, opportunity }: Props) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const period = trendRangeLabel(from, to);
  const presets = [
    { label: "This month", start: today.slice(0, 8) + "01", href: resetHref + "#dashboard-trends" },
    ...[7, 30].map(days => {
      const first = new Date(Date.parse(today) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      const url = new URL(resetHref, "https://nicejobs.local");
      url.searchParams.set("registrationFrom", first);
      url.searchParams.set("registrationTo", today);
      return { label: "Last " + days + " days", start: first, href: url.pathname + url.search + "#dashboard-trends" };
    })
  ];
  const activePreset = to === today ? presets.find(preset => preset.start === from) : undefined;
  return <details className={styles.dateControl} open={invalid || undefined} onKeyDown={event => {
    if (event.key === "Escape" && event.currentTarget.open) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }} onToggle={event => {
    if (!event.currentTarget.open) { setStart(from); setEnd(to); }
  }}>
    <summary aria-label={"Date range, " + period}>
      <span className={styles.calendarIcon}><CalendarDays size={17} aria-hidden="true"/></span>
      <span><small>Date range</small><strong>{period}</strong></span>
      <ChevronDown size={15} aria-hidden="true"/>
    </summary>
    <div className={styles.dateEditor}>
      <nav className={styles.datePresets} aria-label="Common trend periods">
        <h3>Quick ranges</h3>
        <div>{presets.map(preset => <Anchor key={preset.label} href={preset.href}
          aria-label={hasFilter && preset === presets[0] ? "Reset to this month" : undefined}
          aria-current={preset === activePreset ? "true" : undefined}>
          {preset === activePreset && <Check size={14} aria-hidden="true"/>}{preset.label}
        </Anchor>)}</div>
      </nav>
      <Form action={base + "#dashboard-trends"} method="get" className={styles.filters} aria-label="Trend date range">
        <h3>Custom range</h3>
        <HiddenField name="view" value="office-admin" /><HiddenField name="companyId" value={companyId} />
        {divisionId && <HiddenField name="divisionId" value={divisionId} />}
        {opportunity && <HiddenField name="opportunity" value={opportunity} />}
        <div className={styles.dateFields}>
          <TextField label="Start date" name="registrationFrom" type="date" value={start} onValueChange={setStart} max={today} isRequired />
          <TextField label="End date" name="registrationTo" type="date" value={end} onValueChange={setEnd} min={start || undefined} max={today} isRequired />
          <Button type="submit" color="primary">Apply dates</Button>
        </div>
      </Form>
    </div>
  </details>;
}
