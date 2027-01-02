"use client";

import { useMemo, type CSSProperties } from "react";
import { CardTitle } from "@/components/CardTitle";
import { PageHeader } from "@/components/PageHeader";
import { TimeRangeTabs } from "@/components/TimeRangeTabs";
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
import { CHART_TOOLTIP } from "@/components/chart-theme";
import {
  buildRollingSeries,
  computeSleepAnalytics,
  filterByRange,
  formatClockMinutes,
  mean,
  round1,
  round2,
} from "@/lib/analytics";
import type { DailyVital } from "@/types/health";

const DEFAULT_SLEEP_TARGET_HOURS = 8;

function formatHoursHM(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "—";
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

export function SleepView({ initialVitals }: { initialVitals: DailyVital[] }) {
  const { range } = useTimeRange();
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

  // Floating bedtime -> wake-time range bars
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

  const debtHours = analytics.current14dDebtHours;

  const showNodes = hoursVsNeedData.length <= 31;

  return (
    <div className="space-y-4">
      <PageHeader title="Sleep">
        <TimeRangeTabs />
      </PageHeader>

      {/* 4 Sleep Summary Cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div
          className="glass-card anchor-card flex flex-col p-4 sm:p-5"
          style={{ "--sheen": "var(--cobalt)" } as CSSProperties}
        >
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Duration</CardTitle>
            <span className="badge">30d avg</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi kpi-hero">
              {formatHoursHM(analytics.avgDurationHours30d)}
            </span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">Regularity (SRI)</CardTitle>
            {analytics.sleepRegularityIndex !== null && (
              <span
                className={`badge ${
                  analytics.sleepRegularityIndex >= 80
                    ? "badge-positive"
                    : analytics.sleepRegularityIndex >= 65
                      ? "badge-warning"
                      : "badge-danger"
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
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {analytics.sleepRegularityIndex ?? `±${analytics.bedtimeStdDevMin30d ?? "—"}`}
            </span>
            <span className="kpi-unit">
              {analytics.sleepRegularityIndex !== null ? "/ 100" : "min"}
            </span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--accent-olive)">Sleep vs. need</CardTitle>
            <span className="badge">7d avg</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {formatHoursHM(recent7ActualVsNeed.actual)}
            </span>
            <span className="text-[13px] text-[var(--accent-olive)]">
              / {formatHoursHM(recent7ActualVsNeed.needed)}
            </span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Efficiency</CardTitle>
            <span className="badge">30d avg</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {analytics.avgEfficiency30d ?? "—"}
            </span>
            <span className="kpi-unit">%</span>
          </div>
        </div>
      </section>

      {/* Sleep Stages Stacked Chart */}
      <section className="glass-card p-4 sm:p-5">
        <div className="mb-4 space-y-1.5">
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Sleep stages &amp; duration</CardTitle>
            {analytics.deepPct30d !== null && analytics.remPct30d !== null && (
              <span className="badge tabular-nums" title="Share of sleep, 30-day average">
                Deep {analytics.deepPct30d}% · REM {analytics.remPct30d}%
              </span>
            )}
          </div>
          <div className="legend">
            <span>
              <span className="h-2 w-2 rounded-full bg-[var(--stage-deep)]" /> Deep
            </span>
            <span>
              <span className="h-2 w-2 rounded-full bg-[var(--stage-rem)]" /> REM
            </span>
            <span>
              <span className="h-2 w-2 rounded-full bg-[var(--stage-light)]" /> Light
            </span>
            <span>
              <span className="h-[2px] w-3.5 rounded-full bg-[var(--today)]" /> 30d avg
            </span>
          </div>
        </div>

        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              accessibilityLayer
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
                {...CHART_TOOLTIP}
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
              <Bar dataKey="deepH" stackId="sleep" fill="var(--stage-deep)" isAnimationActive={false} />
              <Bar dataKey="remH" stackId="sleep" fill="var(--stage-rem)" isAnimationActive={false} />
              <Bar dataKey="lightH" stackId="sleep" fill="var(--stage-light)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line
                type="monotone"
                dataKey="rolling30dH"
                stroke="var(--today)"
                strokeWidth={2.25}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Sleep Consistency + Hours vs. Need */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 space-y-1.5">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--solar)">Sleep consistency</CardTitle>
              {analytics.socialJetlagMin !== null && (
                <span
                  className="badge tabular-nums"
                  title="Weekend against weekday sleep midpoint, last 30 nights"
                >
                  Social jetlag {analytics.socialJetlagMin}m
                </span>
              )}
            </div>
            <div className="legend">
              <span>
                <span className="inline-block h-[1px] w-3.5 border-t border-dashed border-[var(--ink-secondary)]" />
                Avg bed / wake
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                accessibilityLayer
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
                  {...CHART_TOOLTIP}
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
                  fill="var(--data-strain)"
                  fillOpacity={0.62}
                  radius={[4, 4, 4, 4]}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 space-y-1.5">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--accent-olive)">Hours vs. need</CardTitle>
              {debtHours !== null && (
                <span
                  className={`badge tabular-nums ${debtHours > 0 ? "badge-warning" : "badge-positive"}`}
                  title={`Against ${targetHours}h a night, last 14 nights`}
                >
                  14d {debtHours > 0 ? "debt" : "surplus"} {formatHoursHM(Math.abs(debtHours))}
                </span>
              )}
            </div>
            <div className="legend">
              <span>
                <span className="inline-block h-2 w-2 rounded-full border-2 border-[var(--ink-secondary)]" />
                Hours of sleep
              </span>
              <span>
                <span className="inline-block h-2 w-2 rounded-full border-2 border-[var(--accent-olive)]" />
                Sleep needed
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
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
                  {...CHART_TOOLTIP}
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
                          fill: "var(--bg-surface)",
                          stroke: "var(--ink-secondary)",
                          strokeWidth: 2,
                        }
                      : false
                  }
                  activeDot={{
                    r: 5,
                    fill: "var(--bg-surface)",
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
                          fill: "var(--bg-surface)",
                          stroke: "var(--accent-olive)",
                          strokeWidth: 2,
                        }
                      : false
                  }
                  activeDot={{
                    r: 5,
                    fill: "var(--bg-surface)",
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
