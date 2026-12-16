"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChartColumn, Minus, Table2, Trophy, CalendarDays } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { countAxis } from "./count-axis";
import { reportDate, trendRangeLabel } from "./trend-range-label";
import { useChartCursor } from "./use-chart-cursor";
import styles from "./weekly-registrations.module.css";

type Week = { from: string; to: string; count: number };
const number = new Intl.NumberFormat("en-IN");
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });
const signed = new Intl.NumberFormat("en-IN", { signDisplay: "exceptZero" });

function WeekChange({ latest, previous }: { latest: number; previous: number }) {
  const delta = latest - previous;
  const Icon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;
  let text = "No change";
  if (delta !== 0) {
    const amount = previous ? percent.format(Math.abs(delta) / previous) : number.format(delta);
    text = (delta > 0 ? "Up " : "Down ") + amount;
  }
  return <span className={styles.change}>
    <span data-trend={Math.sign(delta)}><Icon size={13} aria-hidden="true" />{text}</span> vs. prior week
  </span>;
}

export function WeeklyRegistrations({ weeks }: { weeks: Week[] }) {
  const [table, setTable] = useState(false);
  const cursor = useChartCursor(weeks.length);
  if (!weeks.length) return null;
  const last = weeks.length - 1;
  const total = weeks.reduce((sum, week) => sum + week.count, 0);
  const peak = Math.max(...weeks.map(week => week.count));
  const peakWeeks = weeks.filter(week => week.count === peak);
  const { ticks, top } = countAxis(peak);
  const selected = cursor.selected !== null;
  const detailWeek = selected ? weeks[cursor.index] : peakWeeks[peakWeeks.length - 1];
  const detailTitle = selected ? "Selected week" : peakWeeks.length > 1 ? "Joint busiest week" : "Busiest week";
  const DetailIcon = selected ? CalendarDays : Trophy;
  const detailCount = number.format(detailWeek.count) + (detailWeek.count === 1 ? " registration" : " registrations");
  const activeWeek = weeks[cursor.index];

  return <section className={styles.card} aria-labelledby="weekly-registrations-title">
    <header className={styles.header}>
      <div>
        <h2 id="weekly-registrations-title">Weekly registrations</h2>
        <p>Career Hub · {trendRangeLabel(weeks[0].from, weeks[last].to)}</p>
      </div>
      <div className={styles.switcher} role="group" aria-label="Registration view">
        <Button type="button" size="sm" variant="light" aria-pressed={!table} onPress={() => setTable(false)}>
          <ChartColumn size={15} aria-hidden="true"/>Chart
        </Button>
        <Button type="button" size="sm" variant="light" aria-pressed={table} onPress={() => setTable(true)}>
          <Table2 size={15} aria-hidden="true"/>Table
        </Button>
      </div>
    </header>
    <dl className={styles.metrics}>
      <div><dt>{weeks.length}-week total</dt><dd>{number.format(total)}</dd></div>
      <div><dt>Last 7 days</dt><dd>{number.format(weeks[last].count)}
        {last > 0 && <WeekChange latest={weeks[last].count} previous={weeks[last - 1].count}/>}
      </dd></div>
    </dl>
    {table ? <div className={styles.tableArea}><table>
      <caption className="sr-only">Weekly registrations by date range</caption>
      <thead><tr><th scope="col">Week (UTC)</th><th scope="col">Registrations</th><th scope="col">Change</th></tr></thead>
      <tbody>{weeks.map((week, i) => <tr key={week.from}>
        <th scope="row">{trendRangeLabel(week.from, week.to)}</th><td>{number.format(week.count)}</td>
        <td>{i ? signed.format(week.count - weeks[i - 1].count) : <span aria-label="No prior week in range">—</span>}</td>
      </tr>)}</tbody>
    </table></div> : <>
      <div className={styles.figure}>
        <div className={styles.plotLabels} aria-hidden="true"><span><i/>Registrations</span><span>Week ending (UTC)</span></div>
        <div className={styles.chart}>
          <div className={styles.scale} aria-hidden="true">{ticks.map(tick => <span key={tick}>{compact.format(tick)}</span>)}</div>
          <div className={styles.plot} {...cursor.controls} aria-label="Weekly registrations by week ending"
            aria-valuetext={trendRangeLabel(activeWeek.from, activeWeek.to) + " · " + number.format(activeWeek.count) + (activeWeek.count === 1 ? " registration" : " registrations")}>
            <div className={styles.grid} aria-hidden="true">{ticks.map(tick => <i key={tick}/>)}</div>
            {weeks.map((week, i) => <div className={styles.column} key={week.from} aria-hidden="true"
              data-active={cursor.selected === i} data-peak={peak > 0 && week.count === peak}
              onPointerEnter={() => cursor.select(i)} onPointerDown={() => cursor.select(i)}>
              <div className={styles.bar} data-zero={week.count === 0} style={{height: (week.count / top) * 100 + "%"}}>
                <span>{compact.format(week.count)}</span>
              </div>
            </div>)}
          </div>
          <div className={styles.dates} aria-hidden="true">{weeks.map(week => <span key={week.from}>{reportDate(week.to, "short")}</span>)}</div>
        </div>
      </div>
      <footer className={styles.detail}>
        {total === 0 && !selected ? <p>No registrations during this period.</p> : <>
          <div className={styles.detailPeriod}>
            <span className={styles.detailIcon}><DetailIcon size={17} aria-hidden="true"/></span>
            <div><span>{detailTitle}</span><strong>{trendRangeLabel(detailWeek.from, detailWeek.to)}</strong></div>
          </div>
          <div className={styles.detailValue}><strong>{detailCount}</strong>
            {total > 0 && <span>{percent.format(detailWeek.count / total)} of total</span>}
          </div>
        </>}
      </footer>
    </>}
  </section>;
}
