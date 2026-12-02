"use client";

import { useState } from "react";
import { Button } from "@client/components/ui/primitives";
import { dates, trendRangeLabel } from "./trend-range-label";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import styles from "./dashboard-trends.module.css";

type Trend = NonNullable<Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>["outcomes"]["admissionTrend"]>;
export type ChartSeries = { id: string; title: string; unit: string; plural: string; scope: string; data: Trend; color: string; shortLabel: string };
const numbers = new Intl.NumberFormat("en-IN");

export function DashboardTrendChart({ series, range, period }: { series: ChartSeries[]; range: Trend; period: string }) {
  const [selection, setSelection] = useState("all");
  const chosen = series.find(item => item.id === selection);
  const shown = chosen ? [chosen] : series;
  return <>
    {series.length > 1 && <div className={styles.segments} role="group" aria-label="Displayed statistics">
      {[{ id: "all", shortLabel: "Overview" }, ...series].map(option => <Button key={option.id} size="sm" variant="light"
        aria-pressed={chosen ? chosen.id === option.id : option.id === "all"} onPress={() => setSelection(option.id)}>{option.shortLabel}</Button>)}
    </div>}
    <div className={styles.legend}>
      {series.map(item => <div key={item.id} id={item.id} className={styles.seriesLabel} data-muted={Boolean(chosen && chosen.id !== item.id)}>
        <span className={styles.swatch} style={{ backgroundColor: item.color }} />
        <div><h3>{item.title}</h3><small>{item.scope}</small></div>
        <strong>{numbers.format(item.data.selectedCount)}</strong>
      </div>)}
    </div>
    <TrendPlot series={shown} range={range} period={period}/>
  </>;
}

function TrendPlot({ series, range, period }: { series: ChartSeries[]; range: Trend; period: string }) {
  const peak = Math.max(0, ...series.flatMap(item => item.data.buckets.map(bucket => bucket.count)));
  const step = Math.max(1, Math.ceil(peak / 4));
  const intervals = Math.max(1, Math.ceil(peak / step));
  const top = intervals * step;
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => (intervals - i) * step);
  // Keep single-day reports centered and leave room for markers at both ends.
  const x = (i: number) => range.buckets.length === 1 ? 300 : 6 + (588 * i) / (range.buckets.length - 1);
  const y = (count: number) => 175 - count / top * 170;
  const summary = series.map(({ data, unit, plural }) =>
    numbers.format(data.selectedCount) + " " + (data.selectedCount === 1 ? unit : plural) + ", " + period).join(". ");
  const middle = Math.floor((range.buckets.length - 1) / 2);
  return <div className={styles.chart} role="img" aria-label={summary + ". Exact counts are in the data tables below."}>
    <div className={styles.scale} aria-hidden="true">{ticks.map(tick => <span key={tick}>{numbers.format(tick)}</span>)}</div>
    <div className={styles.plot}>
      <svg aria-hidden="true" viewBox="0 0 600 180" preserveAspectRatio="none">
        <defs>{series.map(({ id, color }) => <linearGradient key={id} id={id + "-fill"} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".27" /><stop offset="1" stopColor={color} stopOpacity=".03" />
        </linearGradient>)}</defs>
        {ticks.map(tick => <line key={tick} x1="0" x2="600" y1={y(tick)} y2={y(tick)} className={styles.gridLine} vectorEffect="non-scaling-stroke" />)}
        {series.map(({ id, color, data }) => {
          const first = data.buckets[0];
          if (!first) return null;
          if (data.buckets.length === 1) return <g key={id} fill={color}>
            <circle cx={x(0)} cy={y(first.count)} r="7" fillOpacity=".16" />
            <circle cx={x(0)} cy={y(first.count)} r="3.8" stroke="white" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
          </g>;
          const line = data.buckets.map((b, i) => (i ? " L " : "M ") + x(i) + "," + y(b.count)).join("");
          return <g key={id}>
            <path d={line + ` L ${x(data.buckets.length - 1)},175 L ${x(0)},175 Z`} fill={`url(#${id}-fill)`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray={id === "verified-admissions-trend" ? "5 3" : undefined} />
          </g>;
        })}
        {range.buckets.map((bucket, i) => {
          const left = i === 0 ? 0 : (x(i - 1) + x(i)) / 2;
          const right = i === range.buckets.length - 1 ? 600 : (x(i) + x(i + 1)) / 2;
          return <g key={bucket.from} className={styles.hover}>
            <title>{trendRangeLabel(bucket.from, bucket.to) + " · " + series.map(item => numbers.format(item.data.buckets[i].count) + " " + (item.data.buckets[i].count === 1 ? item.unit : item.plural)).join(" · ")}</title>
            <rect x={left} y="0" width={right - left} height="180" fill="transparent" />
            <line x1={x(i)} x2={x(i)} y1="5" y2="175" vectorEffect="non-scaling-stroke"/>
            {series.map(item => <circle key={item.id} cx={x(i)} cy={y(item.data.buckets[i].count)} r="3.5" fill={item.color} vectorEffect="non-scaling-stroke"/>)}
          </g>;
        })}
      </svg>
      {peak === 0 && <span className={styles.empty}>No {series.map(item => item.plural).join(" or ")} in this date range.</span>}
    </div>
    <div className={styles.axis} aria-hidden="true"><span>{dates.format(new Date(range.from))}</span>
      {range.buckets.length > 4 && <span className={styles.midLabel} style={{left: x(middle) / 6 + "%"}}>{dates.format(new Date(range.buckets[middle].from))}</span>}
      {range.from !== range.to && <span>{dates.format(new Date(range.to))}</span>}
    </div>
  </div>;
}
