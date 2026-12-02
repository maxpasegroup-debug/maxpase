import type { DashboardAnalytics } from "@server/services/nicejobs/dashboard-analytics";
import { currency, formatMinor } from "@server/services/nicejobs/money";
import { trendRangeLabel } from "./dashboard-trends";
import styles from "./workforce-analytics.module.css";

type Point = { from: string; to: string; amount: bigint };
function Series({ title, points, format }: { title: string; points: Point[]; format: (value: bigint) => string }) {
  const lo = points.reduce((a, p) => p.amount < a ? p.amount : a, 0n);
  const hi = points.reduce((a, p) => p.amount > a ? p.amount : a, 0n);
  const span = hi - lo || 1n;
  function y(value: bigint) { return 56 - Number((value - lo) * 5000n / span) / 100; }
  const coordinates = points.map((p, i) => [points.length === 1 ? 150 : 4 + i * 292 / (points.length - 1), y(p.amount)]);
  const latest = points.at(-1);
  const line = coordinates.map(([x, height]) => x + "," + height).join(" ");
  const baseline = y(0n);
  return <section className={styles.series}>
    <div className={styles.seriesHead}><h3>{title}</h3>{latest && <div className={styles.lastValue}>
      <strong>{format(latest.amount)}</strong><small>Period ending {latest.to}</small>
    </div>}</div>
    {latest ? <>
      <svg role="img" aria-label={title + " trend. Exact values are in the table."} viewBox="0 0 300 62" preserveAspectRatio="none">
        {[6, 31, 56].map(height => <line key={height} x1="0" x2="300" y1={height} y2={height} className={styles.gridLine} vectorEffect="non-scaling-stroke"/>)}
        {coordinates.length > 1 && <polygon points={coordinates[0][0] + "," + baseline + " " + line + " " + coordinates[coordinates.length - 1][0] + "," + baseline} className={styles.area}/>}
        <line x1="0" x2="300" y1={baseline} y2={baseline} className={styles.base} vectorEffect="non-scaling-stroke"/>
        <polyline points={line} vectorEffect="non-scaling-stroke" />
        {coordinates.length === 1 && <circle cx={coordinates[0][0]} cy={coordinates[0][1]} r="2.5" />}
      </svg>
      <div className={styles.axis}><span>{points[0].from}</span>{latest.to !== points[0].from && <span>{latest.to}</span>}</div>
    </> : <p>No observations in this period.</p>}
    <details><summary>View exact values</summary><table><caption>{title} by reporting period (UTC)</caption><thead><tr><th scope="col">Period</th><th scope="col">Value</th></tr></thead>
      <tbody>{points.map(p => <tr key={p.from}><th scope="row">{trendRangeLabel(p.from, p.to)}</th><td>{format(p.amount)}</td></tr>)}</tbody>
    </table></details></section>;
}

export function WorkforceAnalytics({ data, opportunity }: { data: DashboardAnalytics; opportunity: string }) {
  if (!data.mission && !data.liability && !data.eligibility) return null;
  const number = (n: bigint) => n.toLocaleString("en-IN");
  return <section className={styles.panel} aria-labelledby="workforce-trends-title"><header><h2 id="workforce-trends-title">Workforce and finance trends</h2>
    <p>{opportunity} · {trendRangeLabel(data.from, data.to)} · {data.interval} · UTC</p></header>
    <div className={styles.metrics}>
      {data.mission && <div><h3>Active daily mission participants</h3><strong>{data.mission.todayParticipants.toLocaleString("en-IN")}</strong><small>Distinct participants working on missions today (UTC)</small></div>}
      {data.eligibility && <div><h3>Participants eligible for next opportunity</h3>{data.eligibility.targets.length ? <>
        <strong>{data.eligibility.count.toLocaleString("en-IN")}</strong><small>Meet the published entry requirements in this scope · {data.eligibility.targets.join(", ")}</small>
      </> : <p>No published next-opportunity rule for this selection.</p>}</div>}
    </div>
    <div className={styles.charts}>
      {data.mission && <>
        <Series title="Participants active on missions" points={data.mission.buckets.map(b => ({ ...b, amount: BigInt(b.participants) }))} format={number} />
        <Series title="Mission completions" points={data.mission.buckets.map(b => ({ ...b, amount: BigInt(b.completions) }))} format={number} />
      </>}
      {data.liability?.map(series => {
        const code = currency.safeParse(series.currency);
        return <Series key={series.currency} title={"Incentive liability · " + series.currency} points={series.buckets.map(b => ({ ...b, amount: BigInt(b.amountMinor) }))}
          format={amount => code.success ? formatMinor(amount, code.data) : series.currency + " " + amount.toString() + " minor units"} />;
      })}
    </div>
    {data.mission && <p className={styles.note}>Participation counts people who started or submitted training or updated an assigned task. Completions count completed training activities and assigned tasks.</p>}
    {data.liability && <p className={styles.note}>{data.liability.length ? "Each currency shows the outstanding balance at the end of each period, including earlier postings and verified payments." : "No posted incentive balances through the end of this period."}</p>}
  </section>;
}
