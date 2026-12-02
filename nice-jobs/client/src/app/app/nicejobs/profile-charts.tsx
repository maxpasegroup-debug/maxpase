"use client";

import type { ApexOptions } from "apexcharts";
import dynamic from "next/dynamic";
import { useAppearanceMode } from "@client/components/ui/appearance";

const Chart = dynamic(() => import("./profile-apex-renderer"), { ssr: false });
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const shortCurrency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });
const days = [0, 5, 10, 15, 20, 25, 30];

function useChartOptions() {
  const dark = useAppearanceMode() === "dark";
  return {
    theme: { mode: dark ? "dark" : "light" },
    chart: {
      background: "transparent", foreColor: dark ? "#bfd0df" : "#506579", fontFamily: "inherit",
      animations: { enabled: false }, toolbar: { show: false }, zoom: { enabled: false }, parentHeightOffset: 0
    },
    colors: [dark ? "#8fc1ed" : "#3576a8"], legend: { show: false }, dataLabels: { enabled: false },
    grid: { borderColor: dark ? "#394a59" : "#dbe5ed", strokeDashArray: 4 },
    tooltip: { theme: dark ? "dark" : "light" }
  } satisfies ApexOptions;
}

export function ApplicationStatusBars({ labels, counts }: { labels: string[]; counts: number[] }) {
  const base = useChartOptions();
  const options: ApexOptions = {
    ...base,
    colors: ["#8faabe", "#477da8", "#429991", "#8592a2"],
    dataLabels: { enabled: true, offsetX: 12, style: { colors: [base.chart.foreColor], fontSize: "11px" } },
    plotOptions: { bar: {
      dataLabels: { position: "top" },
      horizontal: true, distributed: true, barHeight: "38%", borderRadius: 4,
      colors: { backgroundBarColors: [base.grid.borderColor], backgroundBarRadius: 4, backgroundBarOpacity: 0.6 }
    } },
    xaxis: { categories: labels, min: 0, max: Math.max(1, ...counts), labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
    grid: { show: false, padding: { top: -12, bottom: -12, left: 0, right: 14 } },
    tooltip: { ...base.tooltip, y: { title: { formatter: () => "Applications" } } }
  };
  return <div className="h-[160px] min-w-0" aria-hidden="true">
    <Chart type="bar" height={160} options={options} series={[{ name: "Applications", data: counts }]} />
  </div>;
}

export function TargetProjection({ amount }: { amount: number }) {
  const base = useChartOptions();
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return <p className="rounded-xl bg-[var(--nj-tint)] p-4 text-sm">Enter a positive whole-rupee target to see your 30-day plan.</p>;
  }
  const values = days.map(day => Math.round(amount * (day / 30)));
  const options: ApexOptions = {
    ...base, stroke: { width: 3, curve: "straight" },
    fill: { type: "gradient", gradient: { shadeIntensity: 0, opacityFrom: 0.4, opacityTo: 0.06, stops: [0, 100] } },
    markers: { size: 3, strokeWidth: 0, hover: { size: 5 } },
    xaxis: { categories: days.map(day => "Day " + day), axisTicks: { show: false }, axisBorder: { show: false }, labels: { rotate: 0, hideOverlappingLabels: true, style: { fontSize: "11px" } } },
    yaxis: { min: 0, max: amount, tickAmount: 3, labels: { formatter: value => shortCurrency.format(value) } },
    tooltip: { ...base.tooltip, y: { formatter: value => value === null ? "—" : currency.format(value) } }
  };
  return <figure className="m-0 min-w-0" aria-label="Cumulative target over 30 days">
    <figcaption className="flex flex-wrap items-end justify-between gap-3">
      <div><span className="text-xs font-medium text-[var(--nj-muted)]">30-day plan</span><strong className="block break-all text-3xl leading-tight font-bold tracking-tight sm:text-4xl">{currency.format(amount)}</strong></div>
      <div className="rounded-xl bg-[var(--nj-tint)] px-3 py-2 text-right"><span className="block text-xs text-[var(--nj-muted)]">Daily average</span><b className="text-sm tabular-nums">{currency.format(amount / 30)}</b></div>
    </figcaption>
    <div className="mt-3 h-[205px] min-w-0" aria-hidden="true">
      <Chart type="area" height={205} options={options} series={[{ name: "Planned target", data: values }]} />
    </div>
    <ul className="sr-only">{days.map((day, index) => <li key={day}>Day {day}: {currency.format(values[index])}</li>)}</ul>
  </figure>;
}
