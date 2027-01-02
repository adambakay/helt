"use client";

import {
  Area,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { CardTitle } from "@/components/CardTitle";
import { CHART_TOOLTIP } from "@/components/chart-theme";
import { mean, round1, type RollingPoint } from "@/lib/analytics";

interface BaselineTrendChartProps {
  title: string;
  unit: string;
  color: string;
  data: RollingPoint[];
  height?: number;
  domain?: [number | "auto", number | "auto"];
}

function formatYAxisTick(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

export function BaselineTrendChart({
  title,
  unit,
  color,
  data,
  height = 240,
  domain,
}: BaselineTrendChartProps) {
  const chartData = data.map((d) => ({
    ...d,
    bandRange:
      d.p10 !== null && d.p90 !== null
        ? ([d.p10, d.p90] as [number, number])
        : null,
  }));

  const average = mean(data.map((d) => d.value).filter((v): v is number => v !== null));
  const averageLabel =
    average === null
      ? ""
      : Math.abs(average) >= 1000
        ? Math.round(average).toLocaleString("en-US")
        : String(round1(average));
  const latest = [...data].reverse().find((d) => d.value !== null);

  return (
    <div className="glass-card p-4 sm:p-5">
      <div className="mb-4 space-y-1.5">
        <div className="flex min-h-6 items-center justify-between gap-2">
          <CardTitle pip={color}>{title}</CardTitle>
          {averageLabel && (
            <span className="badge tabular-nums">
              avg {averageLabel} {unit}
            </span>
          )}
        </div>
        <div className="legend">
          <span>
            <span
              className="inline-block h-[2px] w-3.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            30d avg
          </span>
          <span>
            <span
              className="inline-block h-2 w-3 rounded-[2px]"
              style={{ backgroundColor: "var(--chart-band)" }}
            />
            p10–p90
          </span>
          <span>
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: "var(--chart-dot)" }}
            />
            Daily
          </span>
        </div>
      </div>

      <div style={{ height }} className="w-full">
        {average === null ? (
          <div className="empty-state flex h-full items-center justify-center">
            No {title.toLowerCase()} recorded in this range.
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            accessibilityLayer
            data={chartData}
            margin={{ top: 6, right: 10, left: 4, bottom: 0 }}
          >
            <CartesianGrid
              stroke="var(--chart-grid)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "var(--border-line)" }}
              minTickGap={38}
              tickFormatter={(v: string) => v.slice(5)}
            />
            <YAxis
              domain={domain ?? ["auto", "auto"]}
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={46}
              tickFormatter={formatYAxisTick}
            />
            <Tooltip
              {...CHART_TOOLTIP}
              formatter={(value: unknown, name: string) => {
                if (name === "bandRange" && Array.isArray(value)) {
                  return [`${value[0]} – ${value[1]} ${unit}`, "60d p10–p90"];
                }
                if (typeof value === "number") {
                  const label =
                    name === "rolling30d"
                      ? "30d avg"
                      : name === "rolling7d"
                        ? "7d avg"
                        : "Daily";
                  return [`${value} ${unit}`, label];
                }
                return [String(value), name];
              }}
            />
            <Area
              type="monotone"
              dataKey="bandRange"
              fill="var(--chart-band)"
              fillOpacity={0.38}
              stroke="none"
              isAnimationActive={false}
            />
            <Scatter
              dataKey="value"
              fill="var(--chart-dot)"
              aria-hidden="true"
              fillOpacity={0.5}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rolling7d"
              stroke={color}
              strokeOpacity={0.32}
              strokeWidth={1.25}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rolling30d"
              stroke={color}
              strokeWidth={2.25}
              dot={false}
              isAnimationActive={false}
            />
            <ReferenceLine y={average} stroke="var(--ink-muted)" strokeDasharray="4 4" />
            {latest && (
              <ReferenceDot
                x={latest.date}
                y={latest.value!}
                r={4.5}
                fill="var(--today)"
                stroke="var(--bg-surface)"
                strokeWidth={2}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
        )}
      </div>

      {average !== null && (
        <details className="mt-2">
          <summary className="cursor-pointer select-none text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]">
            View {title} data table
          </summary>
          <div className="mt-2 max-h-[180px] overflow-y-auto rounded-[6px] border border-[var(--border-subtle)]">
            <table className="w-full text-left text-[11px] tabular-nums">
              <thead className="sticky top-0 bg-[var(--bg-surface)] text-[var(--ink-muted)]">
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-2.5 py-1.5 font-medium">Date</th>
                  <th className="px-2.5 py-1.5 font-medium text-right">Daily ({unit})</th>
                  <th className="px-2.5 py-1.5 font-medium text-right">30d avg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {[...chartData].reverse().slice(0, 30).map((row) => (
                  <tr key={row.date}>
                    <td className="px-2.5 py-1 text-[var(--ink-secondary)]">{row.date}</td>
                    <td className="px-2.5 py-1 text-right text-[var(--ink-primary)]">
                      {row.value !== null ? row.value : "—"}
                    </td>
                    <td className="px-2.5 py-1 text-right text-[var(--ink-muted)]">
                      {row.rolling30d !== null ? row.rolling30d : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
