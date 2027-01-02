"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ALERT_PLATE, ALERT_PLATE_BADGE, CardTitle, MetricPip } from "@/components/CardTitle";
import { CHART_TOOLTIP, CHART_TOOLTIP_BAR } from "@/components/chart-theme";
import { ChevronDown, ChevronRight } from "lucide-react";
import { MuscleMap } from "@/components/MuscleMap";
import { PageHeader } from "@/components/PageHeader";
import { TimeRangeTabs } from "@/components/TimeRangeTabs";
import { useTimeRange } from "@/components/TimeRangeProvider";
import {
  aggregateWeeklyWorkouts,
  buildExerciseProgression,
  buildTrainingLoadVsRecovery,
  computeCardioStats,
  computeLiftProgressionTargets,
  computeTrainingBalance,
  filterByRange,
} from "@/lib/analytics";
import { HR_ZONES, hrZoneColor } from "@/lib/hr-zones";
import { computeMuscleLoadFromWorkouts } from "@/lib/muscle-map";
import type { DailyVital, Workout } from "@/types/health";

function formatAxisTick(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

type WorkoutTypeFilter = "all" | "strength" | "running" | "swimming" | "other";

function classifyWorkoutType(w: Workout): Exclude<WorkoutTypeFilter, "all"> {
  if (w.category === "strength") return "strength";
  const lower = w.title.toLowerCase();
  if (lower.includes("run") || lower.includes("treadmill")) return "running";
  if (lower.includes("swim")) return "swimming";
  return "other";
}

function sourceLabel(source: Workout["source"]): string {
  switch (source) {
    case "hevy":
      return "Hevy";
    case "google_health":
      return "Google Health";
    case "apple_health":
      return "Apple Health";
    case "strava":
      return "Strava";
    case "oura":
      return "Oura";
    case "whoop":
      return "WHOOP";
    case "polar":
      return "Polar";
    case "withings":
      return "Withings";
    case "garmin":
      return "Garmin";
    case "amazfit":
      return "Amazfit";
    case "file_import":
      return "GPX / TCX";
    case "helt_mobile":
      return "Helt Mobile";
    default:
      return "Manual";
  }
}

function formatPace(minPerKm: number | null): string {
  if (minPerKm === null) return "—";
  const mins = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - mins) * 60);
  return `${mins}:${String(secs).padStart(2, "0")} /km`;
}

function formatDurationSec(sec: number): string {
  const rounded = Math.round(sec);
  if (rounded < 60) return `${rounded}s`;
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function formatDistanceMeters(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2).replace(/\.00$/, "")} km`;
  return `${Math.round(meters)} m`;
}

function formatSetValue(s: Workout["exercises"][number]["sets"][number]): string {
  const hasWeight = typeof s.weightKg === "number" && s.weightKg > 0;
  const hasReps = typeof s.reps === "number" && s.reps > 0;
  const hasDur = typeof s.durationSec === "number" && s.durationSec > 0;
  const hasDist = typeof s.distanceMeters === "number" && s.distanceMeters > 0;

  let base = "";
  if (hasWeight && hasReps) {
    base = `${s.weightKg} kg × ${s.reps}`;
  } else if (hasWeight && hasDur) {
    base = `${s.weightKg} kg × ${formatDurationSec(s.durationSec!)}`;
  } else if (hasWeight && hasDist) {
    base = `${s.weightKg} kg × ${formatDistanceMeters(s.distanceMeters!)}`;
  } else if (hasDist && hasDur) {
    base = `${formatDistanceMeters(s.distanceMeters!)} · ${formatDurationSec(s.durationSec!)}`;
  } else if (hasDur) {
    base = formatDurationSec(s.durationSec!);
  } else if (hasDist) {
    base = formatDistanceMeters(s.distanceMeters!);
  } else if (hasReps) {
    base = `${s.reps} reps`;
  } else if (hasWeight) {
    base = `${s.weightKg} kg`;
  } else {
    base = "—";
  }

  return s.rpe ? `${base} · RPE ${s.rpe}` : base;
}

/** UTC, like the Overview activity list, so server and browser render the same time. */
function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

function formatSwimPace(secPer100m: number): string {
  const m = Math.floor(secPer100m / 60);
  const s = Math.round(secPer100m % 60);
  return `${m}:${String(s).padStart(2, "0")} /100m`;
}

function WorkoutDetailsDrawer({ w }: { w: Workout }) {
  const details = w.cardioDetails ?? null;
  const hrSeries = details?.hrSeries ?? [];
  const splits = details?.splits ?? [];

  const metricTiles: Array<{ label: string; value: string }> = [];
  if (w.distanceKm !== null) {
    const isSwim = w.title.toLowerCase().includes("swim");
    metricTiles.push({
      label: "Distance",
      value: isSwim ? `${Math.round(w.distanceKm * 1000).toLocaleString("en-US")} m` : `${w.distanceKm} km`,
    });
  }
  if (w.avgPaceMinPerKm !== null) {
    metricTiles.push({ label: "Avg pace", value: formatPace(w.avgPaceMinPerKm) });
  } else if (details?.pacePer100mSec) {
    metricTiles.push({ label: "Avg pace", value: formatSwimPace(details.pacePer100mSec) });
  }
  if (w.avgHrBpm !== null) {
    metricTiles.push({
      label: "Heart rate",
      value: `${w.avgHrBpm}${w.maxHrBpm ? ` / ${w.maxHrBpm}` : ""} bpm`,
    });
  }
  if (w.activeKcal !== null) {
    metricTiles.push({ label: "Active energy", value: `${w.activeKcal} kcal` });
  }
  if (details?.totalKcal) {
    metricTiles.push({ label: "Total energy", value: `${details.totalKcal} kcal` });
  }
  if (details?.elevationGainM !== null && details?.elevationGainM !== undefined) {
    metricTiles.push({ label: "Elevation gain", value: `${details.elevationGainM} m` });
  }
  if (details?.avgCadenceSpm) {
    metricTiles.push({ label: "Avg cadence", value: `${details.avgCadenceSpm} spm` });
  }
  if (details?.avgPowerW) {
    metricTiles.push({ label: "Avg power", value: `${details.avgPowerW} W` });
  }
  if (details?.temperatureC !== null && details?.temperatureC !== undefined) {
    metricTiles.push({
      label: "Weather",
      value: `${details.temperatureC}°C${details.humidityPct ? ` · ${details.humidityPct}%` : ""}`,
    });
  }

  const totalZoneMin = w.hrZones
    ? Math.max(1, w.hrZones.z1 + w.hrZones.z2 + w.hrZones.z3 + w.hrZones.z4 + w.hrZones.z5)
    : 1;

  const minHr = hrSeries.length > 0 ? Math.min(...hrSeries.map((p) => p.bpm)) : 60;
  const maxHr = hrSeries.length > 0 ? Math.max(...hrSeries.map((p) => p.bpm)) : 180;
  const hrSpan = Math.max(25, maxHr - minHr);
  const midIso = new Date(
    (new Date(w.startedAt).getTime() + new Date(w.endedAt).getTime()) / 2,
  ).toISOString();

  return (
    <div className="space-y-4">
      {metricTiles.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {metricTiles.map((tile) => (
            <div key={tile.label}>
              <div className="meta">{tile.label}</div>
              <div className="mt-1 text-[16px] font-medium tabular-nums text-[var(--ink-primary)]">
                {tile.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {(hrSeries.length > 0 || w.hrZones) && (
        <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0 lg:grid-cols-2">
          {hrSeries.length > 0 && (
            <div className="min-w-0">
              <div className="mb-3 flex items-baseline justify-between">
                <span className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
                  <MetricPip color="var(--vermilion)" />
                  Heart rate
                </span>
                <span className="text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {w.avgHrBpm ? `${w.avgHrBpm} avg` : ""}
                  {w.maxHrBpm ? ` · ${w.maxHrBpm} max` : ""} bpm
                </span>
              </div>
              <div className="flex h-24 items-end gap-0.5 border-b border-[var(--border-subtle)] pb-1">
                {hrSeries.map((pt, idx) => {
                  const pct = Math.max(12, Math.round(((pt.bpm - minHr) / hrSpan) * 100));
                  return (
                    <div
                      key={idx}
                      title={`${pt.min}m · ${pt.bpm} bpm`}
                      className="flex-1 rounded-t-[2px]"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: hrZoneColor(pt.bpm),
                      }}
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
                <span>{formatClockTime(w.startedAt)}</span>
                <span>{formatClockTime(midIso)}</span>
                <span>{formatClockTime(w.endedAt)}</span>
              </div>
            </div>
          )}

          {w.hrZones && (
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
                <MetricPip color="var(--vermilion)" />
                Heart rate zones
              </div>
              <div className="space-y-3">
                {HR_ZONES.map((z) => {
                  const mins = w.hrZones![z.key];
                  const pct = Math.round((mins / totalZoneMin) * 100);
                  return (
                    <div key={z.key} className="flex items-center gap-3 text-[12px] tabular-nums">
                      <span className="w-14 shrink-0 text-[var(--ink-secondary)]">{z.label}</span>
                      <div className="meter min-w-0 flex-1">
                        <div
                          style={{
                            width: `${mins > 0 ? Math.max(4, pct) : 0}%`,
                            backgroundColor: z.color,
                          }}
                        />
                      </div>
                      <span className="w-10 text-right font-medium text-[var(--ink-primary)]">
                        {mins}m
                      </span>
                      <span className="hidden w-24 text-right text-[11px] text-[var(--ink-muted)] sm:inline">
                        {z.rangeLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {splits.length > 0 && (
        <div className="border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
            <MetricPip color="var(--cobalt)" />
            Splits
          </div>
          <div className="divide-y divide-[var(--border-subtle)] text-[12px] tabular-nums">
            <div className="grid grid-cols-4 pb-2 text-[11px] text-[var(--ink-muted)]">
              <span>Km</span>
              <span>Time</span>
              <span>Pace</span>
              <span className="text-right">Avg HR</span>
            </div>
            {splits.map((s) => (
              <div key={s.index} className="grid grid-cols-4 py-2 text-[var(--ink-secondary)]">
                <span className="text-[var(--ink-muted)]">{s.index}</span>
                <span>{formatDurationSec(s.durationSec)}</span>
                <span className="text-[var(--ink-primary)]">
                  {s.paceMinPerKm ? formatPace(s.paceMinPerKm) : "—"}
                </span>
                <span className="text-right">
                  {s.avgHrBpm ? `${s.avgHrBpm} bpm` : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function FitnessView({
  initialWorkouts,
  initialVitals,
}: {
  initialWorkouts: Workout[];
  initialVitals: DailyVital[];
}) {
  const { range } = useTimeRange();
  const workouts = useMemo(
    () => filterByRange(initialWorkouts, range),
    [initialWorkouts, range],
  );
  const visibleVitals = useMemo(
    () => filterByRange(initialVitals, range),
    [initialVitals, range],
  );
  const [typeFilter, setTypeFilter] = useState<WorkoutTypeFilter>("strength");
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  useEffect(() => {
    setPage(1);
  }, [range]);

  const filteredWorkouts = useMemo(
    () =>
      typeFilter === "all"
        ? workouts
        : workouts.filter((w) => classifyWorkoutType(w) === typeFilter),
    [workouts, typeFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredWorkouts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pagedWorkouts = useMemo(
    () => filteredWorkouts.slice(pageStart, pageStart + PAGE_SIZE),
    [filteredWorkouts, pageStart],
  );

  const [expandedId, setExpandedId] = useState<string | null>(
    () =>
      initialWorkouts.find((w) => classifyWorkoutType(w) === "strength")?.id ??
      initialWorkouts[0]?.id ??
      null,
  );

  const exerciseNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of workouts) {
      for (const ex of w.exercises) {
        counts.set(ex.title, (counts.get(ex.title) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [workouts]);

  const [selectedExercise, setSelectedExercise] = useState<string>(
    exerciseNames[0] ?? "Barbell Bench Press",
  );

  const weeklySummary = useMemo(
    () => aggregateWeeklyWorkouts(workouts).slice(-20),
    [workouts],
  );

  const loadVsRecovery = useMemo(
    () => buildTrainingLoadVsRecovery(initialVitals, workouts).slice(-20),
    [initialVitals, workouts],
  );

  const vo2Series = useMemo(() => {
    const raw = visibleVitals
      .filter((v): v is DailyVital & { vo2Max: number } => v.vo2Max !== null)
      .map((v) => ({ date: v.date, vo2Max: v.vo2Max }));

    return raw.map((pt, idx) => {
      const windowSlice = raw.slice(Math.max(0, idx - 13), idx + 1);
      const trend =
        Math.round(
          (windowSlice.reduce((sum, item) => sum + item.vo2Max, 0) / windowSlice.length) * 10,
        ) / 10;
      return { date: pt.date, vo2Max: pt.vo2Max, trend };
    });
  }, [visibleVitals]);

  const latestVo2 = vo2Series.length > 0 ? vo2Series[vo2Series.length - 1].trend : null;
  const firstVo2 = vo2Series.length > 1 ? vo2Series[0].trend : null;
  const vo2Delta =
    latestVo2 !== null && firstVo2 !== null
      ? Math.round((latestVo2 - firstVo2) * 10) / 10
      : null;

  const cardioStats = useMemo(() => computeCardioStats(workouts), [workouts]);
  const trainingBalance = useMemo(
    () => computeTrainingBalance(initialVitals, workouts),
    [initialVitals, workouts],
  );
  const liftTargets = useMemo(
    () => computeLiftProgressionTargets(workouts, 12),
    [workouts],
  );

  const progression = useMemo(
    () => buildExerciseProgression(workouts, selectedExercise),
    [workouts, selectedExercise],
  );

  // Above 1.5×, the range linked to higher injury risk, the card turns into an alert plate.
  const loadSpike = trainingBalance.acwr.zone === "spike";
  const latestWeek = loadVsRecovery[loadVsRecovery.length - 1];
  const latestE1Rm = progression[progression.length - 1]?.bestE1RmKg;

  const hevyAvgWeeklyKg = useMemo(() => {
    const recentWeeks = weeklySummary.slice(-4);
    if (recentWeeks.length === 0) return 0;
    return Math.round(
      recentWeeks.reduce((acc, w) => acc + w.totalVolumeKg, 0) / recentWeeks.length,
    );
  }, [weeklySummary]);

  return (
    <div className="space-y-4">
      <PageHeader title="Fitness">
        <TimeRangeTabs />
      </PageHeader>

      {/* 4 Fitness KPI Cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div
          className="glass-card anchor-card flex flex-col p-4 sm:p-5"
          style={{ "--sheen": "var(--solar)" } as CSSProperties}
        >
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">VO2 max</CardTitle>
            <span className="badge">14d trend</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi kpi-hero">
              {latestVo2 ?? "—"}
            </span>
            <span className="kpi-unit">ml/kg/min</span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Cardio</CardTitle>
            <span className="badge">30d</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {cardioStats.distanceKm30d}
            </span>
            <span className="kpi-unit">km</span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--vermilion)">Zone 2</CardTitle>
            <span className="badge">Weekly</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {cardioStats.zone2MinPerWeek}
            </span>
            <span className="kpi-unit">min/wk</span>
          </div>
        </div>

        <div className="glass-card flex flex-col p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--accent-olive)">Strength</CardTitle>
            <span className="badge">4w avg</span>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline gap-1 pt-4 tabular-nums">
            <span className="kpi">
              {hevyAvgWeeklyKg.toLocaleString("en-US")}
            </span>
            <span className="kpi-unit">kg/wk</span>
          </div>
        </div>
      </section>

      {/* Training Balance: EWMA Workload Ratio + Seiler Polarized Intensity Split */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={`glass-card p-4 sm:p-5 ${loadSpike ? ALERT_PLATE : "anchor-card"}`}
          style={loadSpike ? undefined : ({ "--sheen": "var(--solar)" } as CSSProperties)}
        >
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip={loadSpike ? "var(--cream)" : "var(--solar)"}>
              Workload ratio (7d vs. 28d)
            </CardTitle>
            <span
              className={
                loadSpike
                  ? ALERT_PLATE_BADGE
                  : `badge ${
                      trainingBalance.acwr.zone === "sweet_spot"
                        ? "badge-positive"
                        : trainingBalance.acwr.zone === "caution"
                          ? "badge-warning"
                          : ""
                    }`
              }
            >
              {trainingBalance.acwr.label}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 tabular-nums">
            <div className="flex items-baseline gap-2">
              <span className="kpi">
                {trainingBalance.acwr.ratio !== null
                  ? `${trainingBalance.acwr.ratio.toFixed(2)}×`
                  : "—"}
              </span>
              <span className="text-[12px] text-[var(--ink-muted)]">sweet spot 0.8–1.3×</span>
            </div>
            <span className="text-[12px] text-[var(--ink-muted)]">
              7d {trainingBalance.acwr.acuteLoad} · 28d {trainingBalance.acwr.chronicLoad}
            </span>
          </div>
          <div className="meter relative mt-4">
            <div
              className="absolute inset-y-0 bg-[var(--accent-olive-soft)]"
              style={{ left: "40%", width: "25%" }}
            />
            {trainingBalance.acwr.ratio !== null && (
              <div
                className="absolute inset-y-0 w-1"
                style={{
                  left: `${Math.min(98, Math.max(2, (trainingBalance.acwr.ratio / 2.0) * 100))}%`,
                  backgroundColor:
                    trainingBalance.acwr.zone === "spike"
                      ? "var(--accent-danger)"
                      : trainingBalance.acwr.zone === "sweet_spot"
                        ? "var(--accent-olive)"
                        : "var(--accent-mustard)",
                }}
              />
            )}
          </div>
        </div>

        <div className="glass-card p-4 sm:p-5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--accent-olive)">Cardio intensity balance (30d)</CardTitle>
            <span
              className={`badge ${
                trainingBalance.polarization.style === "polarized"
                  ? "badge-positive"
                  : trainingBalance.polarization.style === "threshold_heavy"
                    ? "badge-warning"
                    : ""
              }`}
            >
              {trainingBalance.polarization.label}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] tabular-nums">
            <span className="text-[var(--accent-olive)]">
              Easy Z1–2 <strong>{trainingBalance.polarization.easyPct}%</strong>
            </span>
            <span className="text-[var(--accent-mustard)]">
              Grey Z3 <strong>{trainingBalance.polarization.moderatePct}%</strong>
            </span>
            <span className="text-[var(--accent-danger)]">
              Hard Z4–5 <strong>{trainingBalance.polarization.hardPct}%</strong>
            </span>
          </div>
          <div className="meter mt-4 flex gap-px [&>*]:rounded-none">
            {trainingBalance.polarization.totalZoneMin > 0 && (
              <>
                <div
                  style={{
                    width: `${trainingBalance.polarization.easyPct}%`,
                    backgroundColor: "var(--accent-olive)",
                  }}
                />
                <div
                  style={{
                    width: `${trainingBalance.polarization.moderatePct}%`,
                    backgroundColor: "var(--accent-mustard)",
                  }}
                />
                <div
                  style={{
                    width: `${trainingBalance.polarization.hardPct}%`,
                    backgroundColor: "var(--accent-danger)",
                  }}
                />
              </>
            )}
          </div>
        </div>
      </section>

      {/* Training Load vs Recovery Overlay */}
      <section className="glass-card p-4 sm:p-5">
        <div className="mb-4 space-y-1.5">
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">Training load vs. HRV</CardTitle>
            {latestWeek && (
              <span className="badge tabular-nums">
                Latest {latestWeek.trainingMinutes.toLocaleString("en-US")} min
              </span>
            )}
          </div>
          <div className="legend">
            <span>
              <span className="h-2 w-2 rounded-full bg-[var(--chart-neutral)]" /> Weekly training min
            </span>
            <span>
              <span className="h-2 w-2 rounded-full bg-[var(--today)]" /> Latest week
            </span>
            <span>
              <span className="h-[2px] w-3.5 rounded-full bg-[var(--accent-olive)]" /> Weekly avg HRV (ms)
            </span>
          </div>
        </div>

        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              accessibilityLayer
              data={loadVsRecovery}
              margin={{ top: 6, right: 10, left: 4, bottom: 0 }}
            >
              <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="weekStart"
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "var(--border-line)" }}
                tickFormatter={(v: string) => v.slice(5)}
              />
              <YAxis
                yAxisId="load"
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <YAxis
                yAxisId="hrv"
                orientation="right"
                domain={["auto", "auto"]}
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                {...CHART_TOOLTIP}
                formatter={(v: unknown, name: string) => {
                  if (name === "trainingMinutes") return [`${v} min`, "Training"];
                  if (name === "avgHrvMs") return [`${v} ms`, "Avg HRV"];
                  return [String(v), name];
                }}
              />
              <Bar
                yAxisId="load"
                dataKey="trainingMinutes"
                maxBarSize={30}
                fill="var(--chart-neutral)"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              >
                {loadVsRecovery.map((w, i) => (
                  <Cell
                    key={w.weekStart}
                    fill={i === loadVsRecovery.length - 1 ? "var(--today)" : "var(--chart-neutral)"}
                  />
                ))}
              </Bar>
              <Line
                yAxisId="hrv"
                type="monotone"
                dataKey="avgHrvMs"
                stroke="var(--accent-olive)"
                strokeWidth={2.25}
                dot={{ r: 2.5, fill: "var(--accent-olive)" }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* VO2 Max + Weekly Heart Rate Zones */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">VO2 max trend</CardTitle>
            {vo2Delta !== null && (
              <span className="badge tabular-nums" title="Change over the selected range">
                {vo2Delta > 0 ? "+" : ""}
                {vo2Delta.toFixed(1)}
              </span>
            )}
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
                data={vo2Series}
                margin={{ top: 6, right: 10, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={46}
                  tickFormatter={formatAxisTick}
                />
                <Tooltip
                  {...CHART_TOOLTIP}
                  formatter={(v: unknown, name: string) => [
                    `${v} ml/kg/min`,
                    name === "trend" ? "14d trend" : "Daily",
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="trend"
                  stroke="var(--ink-primary)"
                  strokeWidth={2.25}
                  dot={{ r: 2, fill: "var(--ink-primary)" }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 space-y-1.5">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--vermilion)">Time in heart rate zones</CardTitle>
              <span className="badge">min/wk</span>
            </div>
            <div className="legend">
              {HR_ZONES.map((z, idx) => (
                <span key={z.key}>
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: z.color }}
                    aria-hidden="true"
                  />
                  Z{idx + 1}
                </span>
              ))}
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                accessibilityLayer
                data={weeklySummary}
                margin={{ top: 6, right: 10, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="weekStart"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={46}
                  tickFormatter={formatAxisTick}
                />
                <Tooltip
                  {...CHART_TOOLTIP_BAR}
                />
                {HR_ZONES.map((z) => (
                  <Bar
                    key={z.key}
                    dataKey={z.key}
                    name={z.label}
                    stackId="z"
                    fill={z.color}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Strength Volume + Estimated 1RM */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 flex min-h-9 items-center justify-between gap-2">
            <CardTitle pip="var(--accent-olive)">Weekly strength volume</CardTitle>
            <span className="badge">kg/wk</span>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                accessibilityLayer
                data={weeklySummary}
                margin={{ top: 6, right: 8, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="weekStart"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={46}
                  tickFormatter={formatAxisTick}
                />
                <Tooltip
                  {...CHART_TOOLTIP_BAR}
                  formatter={(v: unknown) => [
                    `${Number(v).toLocaleString("en-US")} kg`,
                    "Volume",
                  ]}
                />
                <Bar
                  dataKey="totalVolumeKg"
                  maxBarSize={18}
                  fill="var(--ink-primary)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {weeklySummary.map((w, i) => (
                    <Cell
                      key={w.weekStart}
                      fill={i === weeklySummary.length - 1 ? "var(--today)" : "var(--ink-primary)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CardTitle pip="var(--accent-olive)">Estimated 1RM</CardTitle>
              {latestE1Rm !== undefined && (
                <span className="badge tabular-nums">{latestE1Rm} kg</span>
              )}
            </div>
            <label className="sr-only" htmlFor="exercise-select">
              Select exercise
            </label>
            <select
              id="exercise-select"
              value={selectedExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              className="field w-auto max-w-full"
            >
              {exerciseNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
                data={progression}
                margin={{ top: 6, right: 10, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip
                  {...CHART_TOOLTIP}
                  formatter={(v: unknown, name: string) => [
                    `${v} kg`,
                    name === "bestE1RmKg" ? "Est. 1RM" : "Top set",
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="bestE1RmKg"
                  stroke="var(--accent-olive)"
                  strokeWidth={2.25}
                  dot={{ r: 2.5, fill: "var(--accent-olive)" }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Latest Lifts & Progression Targets */}
      {liftTargets.length > 0 && (
        <section className="glass-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-4 sm:px-5">
            <CardTitle pip="var(--solar)">Latest lifts &amp; next targets</CardTitle>
            <span className="badge">Double progression</span>
          </div>
          <div className="-ml-px -mt-px grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4">
            {liftTargets.map((item) => (
              <div
                key={item.exercise}
                className="flex flex-col justify-between border-l border-t border-[var(--border-subtle)] p-4 sm:p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[13px] font-medium leading-snug text-[var(--ink-primary)]">
                      {item.exercise}
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {item.lastDate.slice(5)}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="stat">
                      {item.headline}
                    </span>
                    {item.status === "stalled" && (
                      <span className="badge badge-warning">
                        Stalled · {item.stalledSessions}×
                      </span>
                    )}
                    {item.status === "progressing" && (
                      <span className="badge badge-positive">
                        Up
                      </span>
                    )}
                  </div>

                  <div className="mt-1 text-[12px] tabular-nums text-[var(--ink-secondary)]">
                    Last: {item.latestSetsSummary}
                  </div>
                </div>

                <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                  <div className="text-[12px] font-medium tabular-nums text-[var(--accent-olive)]">
                    Next: {item.nextTarget}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    {item.reason}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Session Log */}
      <section className="glass-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <CardTitle pip="var(--cobalt)">Sessions</CardTitle>
            <span className="badge tabular-nums">
              {filteredWorkouts.length}
              <span className="sr-only"> sessions</span>
            </span>
          </div>

          <label className="sr-only" htmlFor="workout-type-filter">
            Filter workouts by type
          </label>
          <select
            id="workout-type-filter"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as WorkoutTypeFilter);
              setPage(1);
            }}
            className="field w-auto max-w-full"
          >
            <option value="strength">Strength</option>
            <option value="all">All workouts</option>
            <option value="running">Running</option>
            <option value="swimming">Swimming</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {pagedWorkouts.map((w) => {
            const expanded = expandedId === w.id;
            const hasExercises = w.exercises.length > 0;
            const hasDetails =
              hasExercises ||
              w.avgHrBpm !== null ||
              w.hrZones !== null ||
              w.distanceKm !== null ||
              Boolean(w.cardioDetails);
            return (
              <div key={w.id}>
                <button
                  type="button"
                  aria-expanded={hasDetails ? expanded : undefined}
                  onClick={() =>
                    hasDetails && setExpandedId(expanded ? null : w.id)
                  }
                  className={`row-hover flex w-full items-center gap-3 min-h-[52px] px-4 py-3 text-left sm:gap-4 sm:px-5 ${
                    hasDetails ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <span className="w-4 shrink-0 text-[var(--ink-muted)]">
                    {hasDetails ? (
                      expanded ? (
                        <ChevronDown className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                      )
                    ) : null}
                  </span>

                  {/* Desktop/Tablet single-line columns */}
                  <span className="hidden w-24 shrink-0 text-[12px] tabular-nums text-[var(--ink-muted)] sm:inline-block">
                    {w.date}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                      {w.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums text-[var(--ink-muted)] sm:hidden">
                      <span>{w.date}</span>
                      <span>·</span>
                      <span>{w.durationMin} min</span>
                      {w.avgHrBpm && (
                        <>
                          <span>·</span>
                          <span>
                            {w.avgHrBpm}
                            {w.maxHrBpm ? `/${w.maxHrBpm}` : ""} bpm
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="badge max-md:hidden">
                    {sourceLabel(w.source)}
                  </span>
                  <span className="hidden w-20 text-right text-[12px] tabular-nums text-[var(--ink-secondary)] sm:inline-block">
                    {w.durationMin} min
                  </span>
                  <span className="hidden w-28 text-right text-[12px] tabular-nums text-[var(--ink-secondary)] md:inline-block">
                    {w.avgHrBpm
                      ? `${w.avgHrBpm}${w.maxHrBpm ? ` / ${w.maxHrBpm}` : ""} bpm`
                      : "—"}
                  </span>
                  <span className="shrink-0 text-right text-[12px] tabular-nums text-[var(--ink-primary)] sm:w-36">
                    {w.volumeKg
                      ? `${w.volumeKg.toLocaleString("en-US")} kg`
                      : w.distanceKm
                        ? `${w.distanceKm} km${w.avgPaceMinPerKm ? ` · ${formatPace(w.avgPaceMinPerKm)}` : ""}`
                        : w.avgHrBpm
                          ? `${w.avgHrBpm} bpm`
                          : "—"}
                  </span>
                </button>

                {expanded && hasDetails && (
                  <div className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-cream)] p-4 sm:px-12 sm:py-5">
                    <WorkoutDetailsDrawer w={w} />
                    {hasExercises && (() => {
                      const sessionMuscles = computeMuscleLoadFromWorkouts([w]);
                      return (
                        <div className="space-y-4">
                          {sessionMuscles.ranked.length > 0 && (
                            <div className="border-t border-[var(--border-subtle)] pt-4">
                              <div className="mb-3 flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
                                <MetricPip color="var(--solar)" />
                                Muscles worked
                              </div>
                              <MuscleMap
                                map={sessionMuscles.map}
                                ranked={sessionMuscles.ranked}
                                compact
                                unitLabel="sets"
                              />
                            </div>
                          )}
                          <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-[var(--border-subtle)] pt-4 md:grid-cols-2 lg:grid-cols-3">
                            {w.exercises.map((ex, idx) => (
                              <div
                                key={`${w.id}-${idx}`}
                              >
                                <div className="text-[13px] font-medium text-[var(--ink-primary)]">
                                  {ex.title}
                                </div>
                                <div className="mt-2 space-y-1 text-[12px] tabular-nums text-[var(--ink-secondary)]">
                                  {ex.sets.map((s, sIdx) => (
                                    <div key={sIdx} className="flex justify-between">
                                      <span className="text-[var(--ink-muted)]">
                                        {s.type === "warmup" ? "W" : `Set ${sIdx + 1}`}
                                      </span>
                                      <span>{formatSetValue(s)}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {filteredWorkouts.length === 0 && (
          <div className="empty-state">No sessions match this filter and time range.</div>
        )}

        {filteredWorkouts.length > PAGE_SIZE && (
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-[12px] text-[var(--ink-secondary)] sm:px-5">
            <span className="tabular-nums text-[var(--ink-muted)]">
              <span className="max-sm:sr-only">Showing </span>
              {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filteredWorkouts.length)} of{" "}
              {filteredWorkouts.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(Math.max(1, safePage - 1))}
                className="btn-tactile btn btn-secondary btn-sm"
              >
                Previous
              </button>
              <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                className="btn-tactile btn btn-secondary btn-sm"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
