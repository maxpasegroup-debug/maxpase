"use client";

import { useChartCursor } from "./use-chart-cursor";
import { ChevronDown, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { reportDate, trendRangeLabel } from "./trend-range-label";
import styles from "./director-dashboard.module.css";

const numbers = new Intl.NumberFormat("en-IN");
const percent = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });

type Bucket = { from: string; to: string; count: number };

function WeeklyChange({ current, previous }: { current: number; previous: number }) {
  const change = current - previous;
  const Icon = change > 0 ? TrendingUp : change < 0 ? TrendingDown : Minus;
  const direction = change > 0 ? "up" : change < 0 ? "down" : "steady";
  const amount = previous ? percent.format(Math.abs(change / previous)) : numbers.format(Math.abs(change));
  const label = change ? (change > 0 ? "Up " : "Down ") + amount : "No change";
  return <div className={styles.comparison}>
    <span data-direction={direction}><Icon size={14} aria-hidden="true" />{label}</span>
    <small>vs. previous 7 days</small>
  </div>;
}

export function ActivityChart({ buckets, title, scope, measure, weekly = false }: {
  buckets: Bucket[]; title: string; scope: string; measure: string; weekly?: boolean;
}) {
  const cursor = useChartCursor(buckets.length);
  const last = buckets.length - 1;
  if (last < 0) return null;
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const peak = Math.max(0, ...buckets.map(b => b.count));
  const step = Math.max(1, Math.ceil(peak / 4));
  const top = step * Math.min(4, Math.max(1, Math.ceil(peak / step)));
  const ticks = Array.from({ length: 1 + top / step }, (_, index) => top - index * step);
  const labelEvery = Math.max(1, Math.ceil(last / 5));
  const { index, selected } = cursor;
  const bucket = buckets[index];
  const detail = trendRangeLabel(bucket.from, bucket.to) + " · " + numbers.format(bucket.count) + " " + measure;

  const weeklyPoints = weekly ? buckets.map((week, i) =>
    [(i + .5) * 100 / buckets.length, 100 - week.count * 100 / top].join(",")
  ).join(" ") : "";
  return <section className={styles.barPanel} aria-labelledby="activity-chart-title">
    <header className={styles.chartHeading}><div><h2 id="activity-chart-title">{title}</h2><p>{scope}</p></div></header>
    <div className={styles.barSummary}>
      <div><strong>{numbers.format(weekly ? buckets[last].count : total)}</strong>
        <span>{weekly ? "in the last 7 days" : "in this period"}</span></div>
      {weekly && last > 0 && <WeeklyChange current={buckets[last].count} previous={buckets[last - 1].count}/>}
    </div>
    <div className={styles.barChart}>
      <div className={styles.barScale} aria-hidden="true">{ticks.map(tick => <span key={tick}>{numbers.format(tick)}</span>)}</div>
      <div className={styles.barPlot} {...cursor.controls} aria-label={title + " by period"} aria-valuetext={detail}>
        <div className={styles.barsGrid} aria-hidden="true">{ticks.map(tick => <i key={tick}/>)}</div>
        {weekly && <svg aria-hidden="true" className={styles.weeklyLine} viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={weeklyPoints} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>}
        {buckets.map((b, i) => <span className={weekly ? styles.weekSlot : styles.barSlot} key={b.from} data-active={selected === i} aria-hidden="true"
          onPointerEnter={() => cursor.select(i)} onPointerDown={() => cursor.select(i)}>
          {weekly ? <i style={{ bottom: b.count * 100 / top + "%" }}/> :
            <i data-zero={b.count === 0} style={{ height: b.count > 0 ? b.count * 100 / top + "%" : undefined }}/>}
        </span>)}
        {peak === 0 && selected === null && <span className={styles.chartEmpty}>No {measure} in this period</span>}
        {selected !== null && <div aria-hidden="true" className={styles.barTooltip}
          style={{ left: Math.max(22, Math.min(78, (index + .5) / buckets.length * 100)) + "%" }}>
          <span>{trendRangeLabel(bucket.from, bucket.to)}</span><strong>{numbers.format(bucket.count)} {measure}</strong>
        </div>}
      </div>
      <div className={styles.barAxis} aria-hidden="true">{buckets.map((b, i) =>
        <span key={b.from}>{i % labelEvery === 0 || i === last ? reportDate(b.to, "short") : ""}</span>)}</div>
    </div>
    <details className={styles.barData}><summary>View data <ChevronDown size={14} aria-hidden="true"/></summary>
      <div><table><caption>{title} by period (UTC)</caption><thead><tr><th scope="col">Period</th><th scope="col">Count</th></tr></thead>
        <tbody>{buckets.map(b => <tr key={b.from}><th scope="row">{trendRangeLabel(b.from, b.to)}</th><td>{numbers.format(b.count)}</td></tr>)}</tbody></table></div>
    </details>
  </section>;
}

export function AssignmentGauge({ active, total, opportunity }: { active: number; total: number; opportunity: string }) {
  const ratio = total > 0 ? active / total : null;
  let percentage = ratio === null ? "—" : percent.format(ratio);
  if (ratio !== null && ratio > .999 && ratio < 1) percentage = ">99.9%";
  if (ratio !== null && ratio > 0 && ratio < .001) percentage = "<0.1%";
  return <section className={styles.gaugePanel} aria-labelledby="assignment-activity-title">
    <header className={styles.chartHeading}><div><h2 id="assignment-activity-title">Assignment activity</h2><p>{opportunity}</p></div></header>
    <div className={styles.gaugeBody}>
      <div className={styles.gauge}>
        <svg viewBox="0 0 144 144" aria-hidden="true" fill="none">
          <circle cx="72" cy="72" r="61" className={styles.arcTrack}/>
          {ratio !== null && ratio > 0 && <circle cx="72" cy="72" r="61" className={styles.arcValue}
            transform="rotate(-90 72 72)" pathLength="100" strokeDasharray={String(100 * ratio) + " 100"}/>}
        </svg>
        <div className={styles.gaugeValue}><strong>{percentage}</strong><span>Active</span></div>
      </div>
      <dl className={styles.gaugeLegend}>
        <div><dt>Total</dt><dd>{numbers.format(total)}</dd></div>
        <div><dt>Active</dt><dd>{numbers.format(active)}</dd></div>
        <div><dt>Other statuses</dt><dd>{numbers.format(total - active)}</dd></div>
      </dl>
    </div>
    <p className={styles.gaugeNote}>{total ? "Total includes prepared, suspended and ended assignments." : "No assignments in this scope."}</p>
  </section>;
}
