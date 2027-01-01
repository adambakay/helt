"use client";

import { useMemo } from "react";
import { useTimeRange } from "@/components/TimeRangeProvider";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  buildRollingSeries,
  computeSleepAnalytics,
  filterByRange,
  formatClockMinutes,
  mean,
  round1,
  round2,
} from "@/lib/analytics";
import type { DailyVital, TimeRangeKey } from "@/types/health";

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "180d", label: "180D" },
  { key: "all", label: "ALL" },
];

const DEFAULT_SLEEP_TARGET_HOURS = 8;

function formatHoursHM(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "—";
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

export function SleepView({ initialVitals }: { initialVitals: DailyVital[] }) {
  const { range, setRange } = useTimeRange();
  const targetHours = DEFAULT_SLEEP_TARGET_HOURS;

  const analytics = useMemo(
    () => computeSleepAnalytics(initialVitals, targetHours),
    [initialVitals, targetHours],
  );

  const visibleVitals = useMemo(
    () => filterByRange(initialVitals, range),
    [initialVitals, range],
  );
  const visibleDates = useMemo(
    () => new Set(visibleVitals.map((v) => v.date)),
    [visibleVitals],
  );

  const stageChartData = useMemo(() => {
    const rolling = buildRollingSeries(initialVitals, (v) =>
      v.sleepDurationMin !== null ? round1(v.sleepDurationMin / 60) : null,
    );
    const rollingMap = new Map(rolling.map((p) => [p.date, p.rolling30d]));

    return visibleVitals.map((v) => ({
      date: v.date,
      deepH: v.sleepDeepMin !== null ? round1(v.sleepDeepMin / 60) : 0,
      remH: v.sleepRemMin !== null ? round1(v.sleepRemMin / 60) : 0,
      lightH: v.sleepLightMin !== null ? round1(v.sleepLightMin / 60) : 0,
      rolling30dH: rollingMap.get(v.date) ?? null,
    }));
  }, [initialVitals, visibleVitals]);

  const timingSeries = useMemo(
    () => analytics.series.filter((p) => visibleDates.has(p.date)),
    [analytics.series, visibleDates],
  );

  // Floating bedtime -> wake-time range bars (Whoop Sleep Consistency style)
  const consistencyData = useMemo(
    () =>
      timingSeries.map((p) => ({
        date: p.date,
        sleepWindow:
          p.bedtimeMin !== null && p.wakeMin !== null
            ? ([p.bedtimeMin, p.wakeMin] as [number, number])
            : null,
        bedtimeMin: p.bedtimeMin,
        wakeMin: p.wakeMin,
        sleepHours: p.sleepHours,
      })),
    [timingSeries],
  );

  // Hours vs. Need series (target + activity strain adjustment + 3-day carryover deficit)
  const hoursVsNeedData = useMemo(() => {
    const sorted = [...initialVitals].sort((a, b) => a.date.localeCompare(b.date));
    const full = sorted.map((v, idx) => {
      const actualH =
        v.sleepDurationMin !== null ? round2(v.sleepDurationMin / 60) : null;

      // Prior 3-day rolling deficit carryover (25% repaid next night, capped at +0.75h)
      const prior3 = sorted
        .slice(Math.max(0, idx - 3), idx)
        .map((p) =>
          p.sleepDurationMin !== null
            ? Math.max(0, targetHours - p.sleepDurationMin / 60)
            : 0,
        );
      const carryoverH = Math.min(
        0.75,
        prior3.reduce((acc, d) => acc + d, 0) * 0.25,
      );

      // Modest strain bump when active zone minutes exceed 30 min (capped at +0.5h)
      const azm = v.activeZoneMin ?? 0;
      const strainH = azm > 30 ? Math.min(0.5, ((azm - 30) / 60) * 0.35) : 0;

      const neededH = round2(targetHours + carryoverH + strainH);
      return {
        date: v.date,
        actualH,
        neededH,
      };
    });

    const filtered = full.filter((p) => visibleDates.has(p.date));
    // Keep the chart crisp & readable like the Whoop Hours vs. Need view (last 14 days when range is 30d, or full range)
    return filtered;
  }, [initialVitals, targetHours, visibleDates]);

  const recent7ActualVsNeed = useMemo(() => {
    const last7 = hoursVsNeedData.slice(-7);
    const actual = mean(
      last7.map((d) => d.actualH).filter((n): n is number => n !== null),
    );
    const needed = mean(last7.map((d) => d.neededH));
    return { actual, needed };
  }, [hoursVsNeedData]);

  const avgBedtimeMin = useMemo(() => {
    const vals = consistencyData
      .map((d) => d.bedtimeMin)
      .filter((n): n is number => n !== null);
    const m = mean(vals);
    return m !== null ? Math.round(m) : null;
  }, [consistencyData]);

  const avgWakeMin = useMemo(() => {
    const vals = consistencyData
      .map((d) => d.wakeMin)
      .filter((n): n is number => n !== null);
    const m = mean(vals);
    return m !== null ? Math.round(m) : null;
  }, [consistencyData]);

  const showNodes = hoursVsNeedData.length <= 31;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-light tracking-[-0.025em] text-[var(--ink-primary)]">
          Sleep
        </h1>

        <div
          role="group"
          aria-label="Time range"
          className="glass-pill-track inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full p-1"
        >
          {RANGES.map((r) => {
            const active = range === r.key;
            return (
              <button
                key={r.key}
                type="button"
                aria-pressed={active}
                onClick={() => setRange(r.key)}
                className={`btn-tactile rounded-full px-3.5 py-1.5 text-[12px] font-medium ${
                  active
                    ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* 4 Sleep Summary Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="glass-card glass-card-interactive rounded-[7px] p-4 sm:rounded-[7px] sm:p-6">
          <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
            Duration (30d avg)
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums sm:mt-3.5">
            <span className="text-[26px] font-light leading-none tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[34px]">
              {formatHoursHM(analytics.avgDurationHours30d)}
            </span>
          </div>
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] tabular-nums text-[var(--ink-secondary)] sm:mt-4 sm:pt-3 sm:text-[12px]">
            Deep {analytics.deepPct30d ?? "—"}% · REM {analytics.remPct30d ?? "—"}% · Light{" "}
            {analytics.lightPct30d ?? "—"}%
          </div>
        </div>

        <div className="glass-card glass-card-interactive rounded-[7px] p-4 sm:rounded-[7px] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Regularity (SRI)
            </span>
            {analytics.sleepRegularityIndex !== null && (
              <span
                className={`rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium ${
                  analytics.sleepRegularityIndex >= 80
                    ? "bg-[var(--accent-olive-soft)] text-[var(--accent-olive)]"
                    : analytics.sleepRegularityIndex >= 65
                      ? "bg-[var(--bg-elevated)] text-[var(--accent-mustard)]"
                      : "bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]"
                }`}
              >
                {analytics.sleepRegularityIndex >= 80
                  ? "Consistent"
                  : analytics.sleepRegularityIndex >= 65
                    ? "Moderate"
                    : "Irregular"}
              </span>
            )}
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums sm:mt-3.5">
            <span className="text-[26px] font-light leading-none tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[34px]">
              {analytics.sleepRegularityIndex ?? `±${analytics.bedtimeStdDevMin30d ?? "—"}`}
            </span>
            <span className="text-[12px] text-[var(--ink-muted)] sm:text-[13px]">
              {analytics.sleepRegularityIndex !== null ? "/ 100" : "min"}
            </span>
          </div>
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] tabular-nums text-[var(--ink-secondary)] sm:mt-4 sm:pt-3 sm:text-[12px]">
            {analytics.avgBedtime ?? "—"} → {analytics.avgWakeTime ?? "—"}
            {analytics.socialJetlagMin !== null ? ` · Jetlag ${analytics.socialJetlagMin}m` : ""}
          </div>
        </div>

        <div className="glass-card glass-card-interactive rounded-[7px] p-4 sm:rounded-[7px] sm:p-6">
          <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
            Hours vs. need (7d avg)
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5 tabular-nums sm:mt-3.5 sm:gap-2">
            <span className="text-[26px] font-light leading-none tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[34px]">
              {formatHoursHM(recent7ActualVsNeed.actual)}
            </span>
            <span className="text-[12px] text-[var(--accent-olive)] sm:text-[14px]">
              / {formatHoursHM(recent7ActualVsNeed.needed)}
            </span>
          </div>
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] tabular-nums text-[var(--ink-secondary)] sm:mt-4 sm:pt-3 sm:text-[12px]">
            Base target {targetHours}h + strain &amp; carryover
          </div>
        </div>

        <div className="glass-card glass-card-interactive rounded-[7px] p-4 sm:rounded-[7px] sm:p-6">
          <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
            Efficiency (30d avg)
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums sm:mt-3.5">
            <span className="text-[26px] font-light leading-none tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[34px]">
              {analytics.avgEfficiency30d ?? "—"}
            </span>
            <span className="text-[12px] text-[var(--ink-muted)] sm:text-[13px]">%</span>
          </div>
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--ink-secondary)] sm:mt-4 sm:pt-3 sm:text-[12px]">
            Time asleep / in bed
          </div>
        </div>
      </section>

      {/* Sleep Stages Stacked Chart */}
      <section className="glass-card glass-card-interactive rounded-[7px] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
            Sleep stages &amp; duration
          </h2>
          <div className="flex items-center gap-4 text-[11px] text-[var(--ink-muted)]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--chart-deep-sleep)]" /> Deep
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--chart-rem-sleep)]" /> REM
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--chart-light-sleep)]" /> Light
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-[2px] w-3.5 rounded-full bg-[var(--accent-mustard)]" /> 30d avg
            </span>
          </div>
        </div>

        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={stageChartData}
              margin={{ top: 6, right: 8, left: -14, bottom: 0 }}
            >
              <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "var(--border-line)" }}
                minTickGap={36}
                tickFormatter={(v: string) => v.slice(5)}
              />
              <YAxis
                domain={[0, 10]}
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <ReferenceLine
                y={targetHours}
                stroke="var(--ink-muted)"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--bg-cream)",
                  borderColor: "var(--border-strong)",
                  borderRadius: "12px",
                  fontSize: "12px",
                  color: "var(--ink-primary)",
                }}
                formatter={(value: unknown, name: string) => {
                  const labels: Record<string, string> = {
                    deepH: "Deep",
                    remH: "REM",
                    lightH: "Light",
                    rolling30dH: "30d avg",
                  };
                  return [`${value} h`, labels[name] ?? name];
                }}
              />
              <Bar dataKey="deepH" stackId="sleep" fill="var(--chart-deep-sleep)" fillOpacity={0.82} isAnimationActive={false} />
              <Bar dataKey="remH" stackId="sleep" fill="var(--chart-rem-sleep)" fillOpacity={0.78} isAnimationActive={false} />
              <Bar dataKey="lightH" stackId="sleep" fill="var(--chart-light-sleep)" fillOpacity={0.85} isAnimationActive={false} />
              <Line
                type="monotone"
                dataKey="rolling30dH"
                stroke="var(--accent-mustard)"
                strokeWidth={2.25}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Sleep Consistency + Hours vs. Need */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="glass-card glass-card-interactive rounded-[7px] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Sleep consistency
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-[1px] w-3.5 border-t border-dashed border-[var(--ink-secondary)]" />
                Avg bed / wake
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={consistencyData}
                margin={{ top: 6, right: 8, left: -8, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  minTickGap={34}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  reversed
                  domain={[-180, 600]}
                  ticks={[-120, 0, 180, 360, 540]}
                  tickFormatter={(v: number) => formatClockMinutes(v)}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                {avgBedtimeMin !== null && (
                  <ReferenceLine
                    y={avgBedtimeMin}
                    stroke="var(--ink-secondary)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.7}
                  />
                )}
                {avgWakeMin !== null && (
                  <ReferenceLine
                    y={avgWakeMin}
                    stroke="var(--ink-secondary)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.7}
                  />
                )}
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-cream)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "var(--ink-primary)",
                  }}
                  formatter={(value: unknown) => {
                    if (Array.isArray(value) && value.length === 2) {
                      return [
                        `${formatClockMinutes(Number(value[0]))} → ${formatClockMinutes(Number(value[1]))}`,
                        "Sleep window",
                      ];
                    }
                    return [String(value), "Sleep"];
                  }}
                />
                <Bar
                  dataKey="sleepWindow"
                  fill="var(--accent-indigo)"
                  fillOpacity={0.58}
                  radius={[4, 4, 4, 4]}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card glass-card-interactive rounded-[7px] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Hours vs. need
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-[var(--ink-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--ink-secondary)]" />
                Hours of sleep
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--accent-olive)]" />
                Sleep needed
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={hoursVsNeedData}
                margin={{ top: 8, right: 10, left: -12, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  minTickGap={34}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  domain={[5, 10]}
                  tickFormatter={(v: number) => `${v}h`}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-cream)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "var(--ink-primary)",
                  }}
                  formatter={(value: unknown, name: string) => [
                    typeof value === "number" ? formatHoursHM(value) : "—",
                    name === "actualH" ? "Hours of sleep" : "Sleep needed",
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="actualH"
                  stroke="var(--ink-secondary)"
                  strokeWidth={2}
                  dot={
                    showNodes
                      ? {
                          r: 4,
                          fill: "var(--bg-canvas)",
                          stroke: "var(--ink-secondary)",
                          strokeWidth: 2,
                        }
                      : false
                  }
                  activeDot={{
                    r: 5,
                    fill: "var(--bg-canvas)",
                    stroke: "var(--ink-primary)",
                    strokeWidth: 2,
                  }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="neededH"
                  stroke="var(--accent-olive)"
                  strokeWidth={2}
                  dot={
                    showNodes
                      ? {
                          r: 4,
                          fill: "var(--bg-canvas)",
                          stroke: "var(--accent-olive)",
                          strokeWidth: 2,
                        }
                      : false
                  }
                  activeDot={{
                    r: 5,
                    fill: "var(--bg-canvas)",
                    stroke: "var(--accent-olive)",
                    strokeWidth: 2,
                  }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
