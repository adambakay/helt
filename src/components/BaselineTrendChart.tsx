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
    <div className="glass-card glass-card-interactive rounded-[7px] p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
          {title}
        </h3>
        <div className="flex items-center gap-4 text-[11px] text-[var(--ink-muted)]">
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-[2px] w-3.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            30d avg
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-3 rounded-full opacity-50"
              style={{ backgroundColor: "var(--chart-band)" }}
            />
            p10–p90
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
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
              contentStyle={{
                backgroundColor: "var(--bg-cream)",
                borderColor: "var(--border-strong)",
                borderRadius: "12px",
                fontSize: "12px",
                color: "var(--ink-primary)",
              }}
              labelStyle={{
                color: "var(--ink-muted)",
                fontSize: "11px",
                marginBottom: 4,
              }}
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
