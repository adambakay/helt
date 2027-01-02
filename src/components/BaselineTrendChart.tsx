"use client";

import {
  Area,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/components/chart-theme";
import type { RollingPoint } from "@/lib/analytics";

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

  return (
    <div className="glass-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="card-title">
          {title}
        </h2>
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
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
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
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={{ color: "var(--ink-primary)" }}
              labelStyle={{ color: "var(--ink-secondary)", marginBottom: 4 }}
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
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
