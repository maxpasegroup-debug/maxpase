import { ChevronDown } from "lucide-react";
import { trendRangeLabel } from "./trend-range-label";
import styles from "./director-dashboard.module.css";

const numbers = new Intl.NumberFormat("en-IN");
const shortDate = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" });
const percent = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });

type Bucket = { from: string; to: string; count: number };

export function ActivityBars({ buckets, title, scope, measure }: { buckets: Bucket[]; title: string; scope: string; measure: string }) {
  if (!buckets.length) return null;
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const peak = Math.max(0, ...buckets.map(b => b.count));
  const step = Math.max(1, Math.ceil(peak / 4));
  const top = step * Math.min(4, Math.max(1, Math.ceil(peak / step)));
  const ticks = Array.from({ length: 1 + top / step }, (_, index) => top - index * step);
  const labelEvery = Math.max(1, Math.ceil((buckets.length - 1) / 5));
  return <section className={styles.barPanel} aria-labelledby="activity-bars-title">
    <header className={styles.chartHeading}><div><h2 id="activity-bars-title">{title}</h2><p>{scope}</p></div></header>
    <div className={styles.barChart}>
      <div className={styles.barScale} aria-hidden="true">{ticks.map(tick => <span key={tick}>{numbers.format(tick)}</span>)}</div>
      <div className={styles.barPlot} role="img" aria-label={title + ". " + numbers.format(total) + " " + measure + " across the displayed periods. Exact values are available under View data."}>
        <div className={styles.barsGrid} aria-hidden="true">{ticks.map(tick => <i key={tick}/>)}</div>
        {buckets.map(b => <span className={styles.barSlot} key={b.from} title={trendRangeLabel(b.from, b.to) + " · " + numbers.format(b.count) + " " + measure}>
          {b.count > 0 && <i style={{ height: b.count * 100 / top + "%" }}/>}</span>)}
        {peak === 0 && <span className={styles.chartEmpty}>No {measure} in this period</span>}
      </div>
      <div className={styles.barAxis} aria-hidden="true">{buckets.map((b, i) =>
        <span key={b.from}>{i % labelEvery === 0 || i === buckets.length - 1 ? shortDate.format(new Date(b.to)) : ""}</span>)}</div>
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
        <svg viewBox="0 0 300 159" aria-hidden="true" fill="none">
          <path d="M 9 150 A 141 141 0 0 1 291 150" className={styles.arcTrack}/>
          {ratio !== null && ratio > 0 && <path d="M 9 150 A 141 141 0 0 1 291 150" className={styles.arcValue} pathLength="100"
            strokeDasharray={String(100 * ratio) + " 100"}/>}
        </svg>
        <div className={styles.gaugeValue}><strong>{percentage}</strong><span>Active assignments</span></div>
      </div>
      <p>{total ? "Total includes prepared, suspended and ended assignments." : "No assignments in this scope."}</p>
    </div>
    <dl className={styles.gaugeFooter}>
      <div><dt>Total</dt><dd>{numbers.format(total)}</dd></div>
      <div><dt>Active</dt><dd>{numbers.format(active)}</dd></div>
      <div><dt>Other statuses</dt><dd>{numbers.format(total - active)}</dd></div>
    </dl>
  </section>;
}
