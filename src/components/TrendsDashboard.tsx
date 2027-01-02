"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BedDouble,
  Dumbbell,
  Flame,
  Footprints,
  Moon,
  Pencil,
  Utensils,
  X,
} from "lucide-react";
import { DayCalendarPicker, type DayScoreDot } from "@/components/DayCalendarPicker";
import { HealthStatusBadge } from "@/components/HealthStatusBadge";
import { PageHeader } from "@/components/PageHeader";
import { ScoreCard, SparklineCard } from "@/components/ScoreCard";
import { SegmentedControl } from "@/components/SegmentedControl";
import { WeekMatrix } from "@/components/WeekMatrix";
import {
  computeAdaptiveSleepNeedHours,
  computeDailyHealthScores,
  computeEarlyWarningStatus,
  computeHealthAge,
  computeSingleWorkoutStrain,
  formatClockMinutes,
  mean,
  round1,
} from "@/lib/analytics";
import {
  ACTIVITY_CATALOG,
  ACTIVITY_GROUPS,
  resolveActivityProfile,
} from "@/lib/activity-catalog";
import {
  computeAdaptiveTdee,
  computeBanisterStrainTarget,
} from "@/lib/ml-engine";
import type {
  DailyVital,
  FoodLog,
  UserHealthStatus,
  UserProfile,
  Workout,
} from "@/types/health";

type ActiveBreakdown = "sleep" | "recovery" | "strain" | null;

function formatMinHm(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function formatHoursMinWords(mins: number | null | undefined): string {
  if (mins === null || mins === undefined || mins <= 0) return "—";
  const m = Math.round(mins);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

function formatClockIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

function TierPill({ tier }: { tier: "poor" | "sufficient" | "optimal" }) {
  return (
    <div className="flex items-center gap-1" role="img" aria-label={tier}>
      <span
        className="h-1.5 w-5 rounded-full"
        style={{
          backgroundColor: tier === "poor" ? "var(--accent-mustard)" : "var(--border-strong)",
          opacity: tier === "poor" ? 1 : 0.35,
        }}
      />
      <span
        className="h-1.5 w-5 rounded-full"
        style={{
          backgroundColor: tier === "sufficient" ? "var(--ink-secondary)" : "var(--border-strong)",
          opacity: tier === "sufficient" ? 1 : 0.35,
        }}
      />
      <span
        className="h-1.5 w-5 rounded-full"
        style={{
          backgroundColor: tier === "optimal" ? "var(--data-positive)" : "var(--border-strong)",
          opacity: tier === "optimal" ? 1 : 0.35,
        }}
      />
    </div>
  );
}

function ScoreRing({
  label,
  value,
  unit,
  pct,
  color,
  targetRange,
  active,
  onClick,
}: {
  label: string;
  value: string;
  unit?: string;
  pct: number;
  color: string;
  targetRange?: { minPct: number; maxPct: number; color?: string };
  active: boolean;
  onClick: () => void;
}) {
  const size = 128;
  const stroke = 9.5;
  const r = 50;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ * (1 - clamped / 100);

  const tMin = targetRange ? Math.max(0, Math.min(100, targetRange.minPct)) : 0;
  const tMax = targetRange ? Math.max(tMin, Math.min(100, targetRange.maxPct)) : 0;
  const tSpan = tMax - tMin;
  const targetColor = targetRange?.color ?? "var(--data-strain)";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className="btn-tactile group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[12px] px-1 py-1"
    >
      <div
        className="relative flex aspect-square w-full max-w-[92px] items-center justify-center"
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
          {/* Single clean base track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth={stroke}
          />

          {/* Daily target zone highlighted inline on the same track (Strain) */}
          {targetRange && tSpan > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={targetColor}
              strokeOpacity={0.45}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${(tSpan / 100) * circ} ${circ}`}
              strokeDashoffset={-(tMin / 100) * circ}
            />
          )}

          {/* Progress arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute inset-0 flex items-center justify-center tabular-nums">
          <div className="inline-flex items-baseline leading-none">
            <span className="text-[22px] font-medium leading-none tracking-[-0.04em] text-[var(--ink-primary)]">
              {value}
            </span>
            {unit && (
              <span className="ml-0.5 text-[11px] font-normal leading-none text-[var(--ink-muted)]">
                {unit}
              </span>
            )}
          </div>
        </div>
      </div>
      <span
        className={`text-[12px] font-medium transition-colors ${
          active
            ? "text-[var(--ink-primary)]"
            : "text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]"
        }`}
      >
        {label}
      </span>
    </button>
  );
}

function OvernightVitalsRow({
  outliers,
}: {
  outliers: {
    key: string;
    label: string;
    unit: string;
    latest: number | null;
    zScore: number | null;
    isOutlier: boolean;
  }[];
}) {
  // Phone columns are ~60px wide, so they use a short name.
  const shortLabel: Record<string, string> = {
    rhr: "RHR",
    temp: "Temp",
    rr: "Resp",
  };

  return (
    <div className="-mx-1.5 grid grid-cols-5 tabular-nums md:mx-0 md:divide-x md:divide-[var(--border-subtle)] lg:flex-1 lg:border-l lg:border-[var(--border-subtle)]">
      {outliers.map((o) => {
        const valStr =
          o.latest === null
            ? "—"
            : o.key === "temp"
              ? `${o.latest > 0 ? "+" : ""}${o.latest.toFixed(1)}`
              : String(o.latest);

        return (
          <div
            key={o.key}
            className="flex min-w-0 flex-col items-center gap-1.5 md:items-start md:px-3 md:first:pl-0 md:last:pr-0 lg:first:pl-4 xl:px-4"
          >
            <div className="flex items-center gap-2 text-[11px] leading-none text-[var(--ink-secondary)] md:text-[12px]">
              <span
                aria-hidden="true"
                className="hidden h-1.5 w-1.5 shrink-0 rounded-full md:block"
                style={{
                  backgroundColor: o.isOutlier
                    ? "var(--vermilion)"
                    : o.zScore === null
                      ? "var(--border-strong)"
                      : "var(--accent-olive)",
                }}
              />
              <span className="md:hidden">{shortLabel[o.key] ?? o.label}</span>
              <span className="hidden whitespace-nowrap md:inline">{o.label}</span>
            </div>

            <div className="flex flex-col items-center gap-1.5 whitespace-nowrap leading-none md:flex-row md:items-baseline md:gap-2">
              <span className="inline-flex items-baseline gap-px min-[360px]:gap-0.5 md:gap-1">
                <span
                  className={`text-[16px] font-medium leading-none tracking-[-0.02em] md:text-[18px] ${
                    o.isOutlier ? "text-[var(--accent-danger)]" : "text-[var(--ink-primary)]"
                  }`}
                >
                  {valStr}
                </span>
                <span className="text-[11px] leading-none text-[var(--ink-muted)]">{o.unit}</span>
              </span>
              {o.zScore !== null && (
                <span
                  className={`text-[11px] leading-none ${o.isOutlier ? "font-medium" : ""}`}
                  style={{
                    color: o.isOutlier ? "var(--accent-danger)" : "var(--ink-muted)",
                  }}
                >
                  {o.zScore > 0 ? `+${o.zScore}` : o.zScore}σ
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SleepHypnogram({
  deep,
  rem,
  light,
  awake,
  bedtimeMin,
  wakeMin,
}: {
  deep: number;
  rem: number;
  light: number;
  awake: number;
  bedtimeMin: number | null;
  wakeMin: number | null;
}) {
  type StageKey = "awake" | "rem" | "light" | "deep";
  const total = Math.max(1, deep + rem + light + awake);

  // Build physiologically realistic ultradian sleep cycles whose durations sum exactly to deep/rem/light/awake
  const rawSegments = (
    [
      { stage: "awake", min: awake * 0.2 },
      { stage: "light", min: light * 0.14 },
      { stage: "deep", min: deep * 0.52 },
      { stage: "light", min: light * 0.16 },
      { stage: "rem", min: rem * 0.18 },
      { stage: "awake", min: awake * 0.22 },
      { stage: "light", min: light * 0.16 },
      { stage: "deep", min: deep * 0.33 },
      { stage: "light", min: light * 0.16 },
      { stage: "rem", min: rem * 0.34 },
      { stage: "awake", min: awake * 0.28 },
      { stage: "light", min: light * 0.14 },
      { stage: "deep", min: deep * 0.15 },
      { stage: "light", min: light * 0.12 },
      { stage: "rem", min: rem * 0.48 },
      { stage: "light", min: light * 0.12 },
      { stage: "awake", min: awake * 0.3 },
    ] as { stage: StageKey; min: number }[]
  ).filter((s) => s.min >= 0.5);

  const segTotal = rawSegments.reduce((s, x) => s + x.min, 0) || total;
  let cursor = 0;
  const segments = rawSegments.map((s) => {
    const startPct = (cursor / segTotal) * 100;
    const widthPct = (s.min / segTotal) * 100;
    cursor += s.min;
    return { stage: s.stage, startPct, widthPct };
  });

  const lanes: { key: StageKey; label: string; min: number; color: string; y: number }[] = [
    { key: "awake", label: "Awake", min: awake, color: "var(--stage-awake)", y: 18 },
    { key: "rem", label: "REM", min: rem, color: "var(--stage-rem)", y: 60 },
    { key: "light", label: "Light", min: light, color: "var(--stage-light)", y: 102 },
    { key: "deep", label: "Deep", min: deep, color: "var(--stage-deep)", y: 144 },
  ];
  const laneY = Object.fromEntries(lanes.map((l) => [l.key, l.y])) as Record<StageKey, number>;
  const laneColor = Object.fromEntries(lanes.map((l) => [l.key, l.color])) as Record<StageKey, string>;

  // Horizontal geometry is in percentages and vertical in px, so the timeline keeps
  // one height and true 12px labels at every card width.
  const trackH = 18;
  const svgH = 162;

  // Compute midpoint clock label if bedtime & wake are available
  let midClock: string | null = null;
  if (bedtimeMin !== null && wakeMin !== null) {
    const bed = bedtimeMin > wakeMin ? bedtimeMin - 1440 : bedtimeMin;
    const mid = Math.round((bed + wakeMin) / 2);
    midClock = formatClockMinutes(((mid % 1440) + 1440) % 1440);
  }

  return (
    <div className="space-y-2">
      <svg
        width="100%"
        height={svgH}
        className="block select-none overflow-visible"
        role="img"
        aria-label="Nightly sleep stage timeline"
      >
        {/* Layer 1: Rounded pill tracks */}
        {lanes.map((lane) => (
          <rect
            key={`track-${lane.key}`}
            x={0}
            y={lane.y}
            width="100%"
            height={trackH}
            rx={trackH / 2}
            fill="var(--bg-elevated)"
            fillOpacity={0.6}
          />
        ))}

        {/* Layer 2: Vertical transition connectors behind pills and labels */}
        {segments.slice(0, -1).map((seg, i) => {
          const next = segments[i + 1];
          if (seg.stage === next.stage) return null;
          const x = `${seg.startPct + seg.widthPct}%`;
          const y1 = laneY[seg.stage] + trackH / 2;
          const y2 = laneY[next.stage] + trackH / 2;
          return (
            <line
              key={`conn-${i}`}
              x1={x}
              y1={y1}
              x2={x}
              y2={y2}
              stroke={laneColor[seg.stage]}
              strokeOpacity="0.35"
              strokeWidth="1.25"
            />
          );
        })}

        {/* Layer 3: Colored rounded stage pills */}
        {segments.map((seg, i) => {
          const y = laneY[seg.stage];
          const wPct = Math.max(0.9, seg.widthPct);
          return (
            <rect
              key={`seg-${i}`}
              x={`${seg.startPct}%`}
              y={y}
              width={`${wPct}%`}
              height={trackH}
              rx={trackH / 2}
              // Cap the radius at half the width so short segments keep round ends
              style={{ rx: `min(${trackH / 2}px, ${wPct / 2}%)` }}
              fill={laneColor[seg.stage]}
            />
          );
        })}

        {/* Layer 4: Lane labels on top with card-colored halo so connectors break cleanly behind text */}
        {lanes.map((lane) => (
          <text
            key={`label-${lane.key}`}
            x={0}
            y={lane.y - 6}
            fill="var(--ink-primary)"
            stroke="var(--glass-card-bg)"
            strokeWidth="6"
            strokeLinejoin="round"
            paintOrder="stroke"
            fontSize="12"
            fontWeight="500"
          >
            {lane.label}
            <tspan fill="var(--ink-muted)" fontWeight="400">
              {" · "}
              {formatHoursMinWords(lane.min)}
            </tspan>
          </text>
        ))}
      </svg>

      {bedtimeMin !== null && wakeMin !== null && (
        <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
          <span>{formatClockMinutes(bedtimeMin)}</span>
          {midClock && <span>{midClock}</span>}
          <span>{formatClockMinutes(wakeMin)}</span>
        </div>
      )}
    </div>
  );
}

function OverviewMacroDots({
  label,
  valueG,
  targetG,
  pctOfCalories,
  mode,
  color,
}: {
  label: string;
  valueG: number;
  targetG: number;
  pctOfCalories: number;
  mode: "g" | "%";
  color: string;
}) {
  const totalDots = 50;
  const fillRatio = Math.min(1, valueG / Math.max(1, targetG));
  const filledCount = Math.round(fillRatio * totalDots);
  const remaining = Math.round(targetG - valueG);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-10 gap-0.5 sm:gap-1">
        {Array.from({ length: totalDots }).map((_, idx) => {
          const rowFromTop = Math.floor(idx / 10);
          const col = idx % 10;
          const rowFromBottom = 4 - rowFromTop;
          const dotRank = rowFromBottom * 10 + col;
          const lit = dotRank < filledCount;
          return (
            <span
              key={idx}
              className="aspect-square w-full rounded-full transition-opacity"
              style={{
                backgroundColor: lit ? color : "var(--bg-elevated)",
              }}
            />
          );
        })}
      </div>
      <div className="tabular-nums">
        <div className="text-[15px] font-medium leading-tight text-[var(--ink-primary)]">
          {mode === "g" ? `${round1(valueG)}g` : `${pctOfCalories}%`}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-1 text-[11px]">
          <span style={{ color }}>{label}</span>
          <span className="text-[var(--ink-muted)]">
            {remaining >= 0 ? `${remaining}g left` : `+${Math.abs(remaining)}g`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TrendsDashboard({
  initialVitals,
  initialWorkouts = [],
  initialFoodLogs = [],
  initialUserStatus,
  initialProfile,
  storageMode,
}: {
  initialVitals: DailyVital[];
  initialWorkouts?: Workout[];
  initialFoodLogs?: FoodLog[];
  initialUserStatus: UserHealthStatus;
  initialProfile: UserProfile;
  storageMode: "postgres" | "local_demo";
}) {
  const profile = initialProfile;
  const [macroUnitMode, setMacroUnitMode] = useState<"g" | "%">("g");
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [reclassifyingId, setReclassifyingId] = useState<string | null>(null);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [activeBreakdown, setActiveBreakdown] = useState<ActiveBreakdown>(null);

  async function handleReclassify(workoutId: string, activityType: string) {
    if (!activityType) return;
    setReclassifyingId(workoutId);
    try {
      const res = await fetch("/api/workouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: workoutId, activityType }),
      });
      if (res.ok) {
        const data = (await res.json()) as { workout?: Workout };
        if (data.workout) {
          setWorkouts((prev) =>
            prev.map((w) => (w.id === workoutId ? data.workout! : w)),
          );
          setEditingActivityId(null);
        }
      }
    } finally {
      setReclassifyingId(null);
    }
  }

  const sortedVitals = useMemo(
    () => [...initialVitals].sort((a, b) => a.date.localeCompare(b.date)),
    [initialVitals],
  );
  const latestDate =
    sortedVitals[sortedVitals.length - 1]?.date ??
    new Date().toISOString().slice(0, 10);
  const earliestDate = sortedVitals[0]?.date ?? latestDate;
  const [selectedDate, setSelectedDate] = useState<string>(latestDate);

  // The reader's own calendar day is only known in the browser, so it is set after mount.
  const [todayDate, setTodayDate] = useState<string | null>(null);
  useEffect(() => {
    const now = new Date();
    setTodayDate(
      [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((n) => String(n).padStart(2, "0"))
        .join("-"),
    );
  }, []);

  const scores = useMemo(
    () => computeDailyHealthScores(sortedVitals, workouts),
    [sortedVitals, workouts],
  );

  const dayDots = useMemo(() => {
    const map = new Map<string, DayScoreDot>();
    for (const v of sortedVitals) {
      map.set(v.date, { recoveryPct: null, hasData: true });
    }
    for (const s of scores.series) {
      map.set(s.date, { recoveryPct: s.recoveryPct, hasData: true });
    }
    return map;
  }, [sortedVitals, scores.series]);

  const vitalsUpToSelected = useMemo(
    () => sortedVitals.filter((v) => v.date <= selectedDate),
    [sortedVitals, selectedDate],
  );

  const selectedVital = useMemo(
    () => sortedVitals.find((v) => v.date === selectedDate) ?? null,
    [sortedVitals, selectedDate],
  );

  const earlyWarning = useMemo(
    () => computeEarlyWarningStatus(vitalsUpToSelected),
    [vitalsUpToSelected],
  );

  const banisterTarget = useMemo(
    () =>
      computeBanisterStrainTarget(
        vitalsUpToSelected,
        workouts.filter((w) => w.date <= selectedDate),
        initialUserStatus.status,
      ),
    [vitalsUpToSelected, workouts, selectedDate, initialUserStatus.status],
  );

  const healthAge = useMemo(
    () =>
      computeHealthAge(
        sortedVitals,
        workouts,
        profile.chronologicalAge,
        profile.sex,
      ),
    [sortedVitals, workouts, profile],
  );

  const adaptiveTdee = useMemo(
    () => computeAdaptiveTdee(sortedVitals, initialFoodLogs, profile),
    [sortedVitals, initialFoodLogs, profile],
  );

  const selectedNutrition = useMemo(() => {
    const dayLogs = initialFoodLogs.filter((l) => l.date === selectedDate);
    const calories = dayLogs.reduce((s, l) => s + l.calories, 0);
    const protein = round1(dayLogs.reduce((s, l) => s + l.proteinG, 0));
    const carbs = round1(dayLogs.reduce((s, l) => s + l.carbsG, 0));
    const fat = round1(dayLogs.reduce((s, l) => s + l.fatG, 0));
    const fiber = round1(dayLogs.reduce((s, l) => s + (l.fiberG ?? 0), 0));
    const macroKcal = Math.max(1, protein * 4 + carbs * 4 + fat * 9);
    const latestWt =
      [...sortedVitals].reverse().find((v) => v.weightKg != null && v.weightKg > 0)?.weightKg ??
      null;
    const proteinPerKg = latestWt && latestWt > 0 ? round1(protein / latestWt) : null;
    const calTarget = profile.calorieTarget ?? 2200;
    const proteinTarget = profile.proteinTargetG ?? 165;
    const carbsTarget = profile.carbsTargetG ?? 248;
    const fatTarget = profile.fatTargetG ?? 61;
    const netEnergy = calories - adaptiveTdee.estimatedTdee;
    const netMarkerPct = Math.max(3, Math.min(97, ((netEnergy + 1200) / 2400) * 100));
    return {
      calories,
      calTarget,
      calLeft: calTarget - calories,
      protein,
      proteinTarget,
      carbs,
      carbsTarget,
      fat,
      fatTarget,
      fiber,
      proteinPerKg,
      proteinPct: calories > 0 ? Math.round(((protein * 4) / macroKcal) * 100) : 0,
      carbsPct: calories > 0 ? Math.round(((carbs * 4) / macroKcal) * 100) : 0,
      fatPct: calories > 0 ? Math.round(((fat * 9) / macroKcal) * 100) : 0,
      netEnergy,
      netMarkerPct,
    };
  }, [initialFoodLogs, selectedDate, sortedVitals, profile, adaptiveTdee.estimatedTdee]);

  const selectedDayScores = useMemo(() => {
    const upTo = scores.series.filter((p) => p.date <= selectedDate);
    const exact = scores.series.find((p) => p.date === selectedDate) ?? null;

    const withSleep = upTo.filter((p) => p.sleepPct !== null);
    const withRec = upTo.filter((p) => p.recoveryPct !== null);
    const withStrain = upTo.filter((p) => p.strain !== null);

    const avg7Sleep = mean(withSleep.slice(-7).map((p) => p.sleepPct!));
    const avg7Rec = mean(withRec.slice(-7).map((p) => p.recoveryPct!));
    const avg7Strain = mean(withStrain.slice(-7).map((p) => p.strain!));

    return {
      date: selectedDate,
      sleepPct: exact?.sleepPct ?? null,
      avg7dSleepPct: avg7Sleep !== null ? Math.round(avg7Sleep) : null,
      recoveryPct: exact?.recoveryPct ?? null,
      avg7dRecoveryPct: avg7Rec !== null ? Math.round(avg7Rec) : null,
      strain: exact?.strain ?? null,
      avg7dStrain: avg7Strain !== null ? round1(avg7Strain) : null,
    };
  }, [scores.series, selectedDate]);

  // Two weeks ending on the day being viewed, for the score card bars
  const spark = useMemo(() => {
    const window = scores.series.filter((p) => p.date <= selectedDate).slice(-14);
    const vitalsWindow = vitalsUpToSelected.slice(-14);
    return {
      sleep: window.map((p) => ({ date: p.date, value: p.sleepPct })),
      recovery: window.map((p) => ({ date: p.date, value: p.recoveryPct })),
      strain: window.map((p) => ({ date: p.date, value: p.strain })),
      hrv: vitalsWindow.map((v) => ({ date: v.date, value: v.hrvRmssdMs })),
      rhr: vitalsWindow.map((v) => ({ date: v.date, value: v.restingHrBpm })),
    };
  }, [scores.series, selectedDate, vitalsUpToSelected]);

  const weekDays = useMemo(() => {
    const scoreByDate = new Map(scores.series.map((p) => [p.date, p]));
    return sortedVitals.slice(-7).map((v) => ({
      date: v.date,
      recoveryPct: scoreByDate.get(v.date)?.recoveryPct ?? null,
      sleepHours: v.sleepDurationMin !== null ? round1(v.sleepDurationMin / 60) : null,
      strain: scoreByDate.get(v.date)?.strain ?? null,
      steps: v.steps,
    }));
  }, [scores.series, sortedVitals]);

  // Tracked workouts for the selected date (sorted chronologically)
  const dayActivities = useMemo(
    () =>
      workouts
        .filter((w) => w.date === selectedDate)
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
        .map((w) => ({
          workout: w,
          strain: computeSingleWorkoutStrain(w),
          profile: resolveActivityProfile(w),
        })),
    [workouts, selectedDate],
  );

  const adaptiveSleepNeedHours = useMemo(
    () => computeAdaptiveSleepNeedHours(sortedVitals, workouts),
    [sortedVitals, workouts],
  );

  // Detailed breakdowns for Sleep / Recovery / Strain vs prior 30 days
  const breakdowns = useMemo(() => {
    const prior30V = vitalsUpToSelected.slice(-31, -1);
    const prior30Start = prior30V[0]?.date ?? "";
    const dayWorkouts = workouts.filter((w) => w.date === selectedDate);
    const prior30Workouts = workouts.filter(
      (w) => prior30Start && w.date >= prior30Start && w.date < selectedDate,
    );
    const priorDays = Math.max(1, prior30V.length);

    // Sleep breakdown (using adaptive 90d recovery-derived sleep need)
    const sleepTargetMin = adaptiveSleepNeedHours * 60;
    const hoursVsNeedPct =
      selectedVital?.sleepDurationMin !== null && selectedVital?.sleepDurationMin !== undefined
        ? Math.min(100, Math.round((selectedVital.sleepDurationMin / sleepTargetMin) * 100))
        : null;
    const priorBeds = prior30V
      .map((v) => v.bedtimeMinFromMidnight)
      .filter((n): n is number => n !== null);
    const avgBed = mean(priorBeds);
    const consistencyPct =
      selectedVital?.bedtimeMinFromMidnight !== null &&
      selectedVital?.bedtimeMinFromMidnight !== undefined &&
      avgBed !== null
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round(100 - (Math.abs(selectedVital.bedtimeMinFromMidnight - avgBed) / 90) * 100),
            ),
          )
        : null;
    const efficiencyPct =
      selectedVital?.sleepEfficiencyPct !== null && selectedVital?.sleepEfficiencyPct !== undefined
        ? Math.round(selectedVital.sleepEfficiencyPct)
        : null;
    const restorativePct =
      selectedVital?.sleepDurationMin &&
      selectedVital.sleepDeepMin !== null &&
      selectedVital.sleepRemMin !== null
        ? Math.round(
            ((selectedVital.sleepDeepMin + selectedVital.sleepRemMin) /
              selectedVital.sleepDurationMin) *
              100,
          )
        : null;

    // Recovery breakdown (selected day vs 30d avg)
    const avg30Hrv = mean(
      prior30V.map((v) => v.hrvRmssdMs).filter((n): n is number => n !== null),
    );
    const avg30Rhr = mean(
      prior30V.map((v) => v.restingHrBpm).filter((n): n is number => n !== null),
    );
    const avg30Resp = mean(
      prior30V.map((v) => v.respiratoryRateRpm).filter((n): n is number => n !== null),
    );
    const avg30SleepScore = mean(
      scores.series
        .filter((p) => p.date >= prior30Start && p.date < selectedDate && p.sleepPct !== null)
        .map((p) => p.sleepPct!),
    );

    // Strain breakdown (selected day vs 30d daily avg)
    const sumZones = (ws: Workout[]) => {
      let z13 = 0;
      let z45 = 0;
      let strength = 0;
      for (const w of ws) {
        if (w.hrZones) {
          z13 += w.hrZones.z1 + w.hrZones.z2 + w.hrZones.z3;
          z45 += w.hrZones.z4 + w.hrZones.z5;
        }
        if (w.category === "strength") strength += w.durationMin;
      }
      return { z13, z45, strength };
    };
    const dayZ = sumZones(dayWorkouts);
    const priorZ = sumZones(prior30Workouts);
    const avg30Steps = mean(
      prior30V.map((v) => v.steps).filter((n): n is number => n !== null),
    );

    return {
      sleep: [
        {
          label: "Hours vs. needed",
          value: hoursVsNeedPct !== null ? `${hoursVsNeedPct}%` : "—",
          tier:
            hoursVsNeedPct === null
              ? ("sufficient" as const)
              : hoursVsNeedPct >= 85
                ? ("optimal" as const)
                : hoursVsNeedPct >= 70
                  ? ("sufficient" as const)
                  : ("poor" as const),
        },
        {
          label: "Sleep consistency",
          value: consistencyPct !== null ? `${consistencyPct}%` : "—",
          tier:
            consistencyPct === null
              ? ("sufficient" as const)
              : consistencyPct >= 80
                ? ("optimal" as const)
                : consistencyPct >= 65
                  ? ("sufficient" as const)
                  : ("poor" as const),
        },
        {
          label: "Sleep efficiency",
          value: efficiencyPct !== null ? `${efficiencyPct}%` : "—",
          tier:
            efficiencyPct === null
              ? ("sufficient" as const)
              : efficiencyPct >= 90
                ? ("optimal" as const)
                : efficiencyPct >= 80
                  ? ("sufficient" as const)
                  : ("poor" as const),
        },
        {
          label: "Restorative sleep (Deep + REM)",
          value: restorativePct !== null ? `${restorativePct}%` : "—",
          tier:
            restorativePct === null
              ? ("sufficient" as const)
              : restorativePct >= 38
                ? ("optimal" as const)
                : restorativePct >= 28
                  ? ("sufficient" as const)
                  : ("poor" as const),
        },
      ],
      recovery: [
        {
          label: "Heart rate variability",
          value: selectedVital?.hrvRmssdMs !== null && selectedVital?.hrvRmssdMs !== undefined
            ? `${selectedVital.hrvRmssdMs} ms`
            : "—",
          avg: avg30Hrv !== null ? `${round1(avg30Hrv)} ms` : "—",
          good:
            selectedVital?.hrvRmssdMs !== null &&
            selectedVital?.hrvRmssdMs !== undefined &&
            avg30Hrv !== null
              ? selectedVital.hrvRmssdMs >= avg30Hrv
              : null,
        },
        {
          label: "Resting heart rate",
          value: selectedVital?.restingHrBpm !== null && selectedVital?.restingHrBpm !== undefined
            ? `${selectedVital.restingHrBpm} bpm`
            : "—",
          avg: avg30Rhr !== null ? `${round1(avg30Rhr)} bpm` : "—",
          good:
            selectedVital?.restingHrBpm !== null &&
            selectedVital?.restingHrBpm !== undefined &&
            avg30Rhr !== null
              ? selectedVital.restingHrBpm <= avg30Rhr
              : null,
        },
        {
          label: "Respiratory rate",
          value:
            selectedVital?.respiratoryRateRpm !== null &&
            selectedVital?.respiratoryRateRpm !== undefined
              ? `${selectedVital.respiratoryRateRpm} rpm`
              : "—",
          avg: avg30Resp !== null ? `${round1(avg30Resp)} rpm` : "—",
          good:
            selectedVital?.respiratoryRateRpm !== null &&
            selectedVital?.respiratoryRateRpm !== undefined &&
            avg30Resp !== null
              ? selectedVital.respiratoryRateRpm <= avg30Resp + 0.5
              : null,
        },
        {
          label: "Sleep performance",
          value: selectedDayScores.sleepPct !== null ? `${selectedDayScores.sleepPct}%` : "—",
          avg: avg30SleepScore !== null ? `${Math.round(avg30SleepScore)}%` : "—",
          good:
            selectedDayScores.sleepPct !== null && avg30SleepScore !== null
              ? selectedDayScores.sleepPct >= avg30SleepScore
              : null,
        },
      ],
      strain: [
        {
          label: "Heart rate zones 1–3",
          value: formatMinHm(dayZ.z13),
          avg: formatMinHm(priorZ.z13 / priorDays),
        },
        {
          label: "Heart rate zones 4–5",
          value: formatMinHm(dayZ.z45),
          avg: formatMinHm(priorZ.z45 / priorDays),
        },
        {
          label: "Strength activity time",
          value: formatMinHm(dayZ.strength),
          avg: formatMinHm(priorZ.strength / priorDays),
        },
        {
          label: "Steps",
          value:
            selectedVital?.steps !== null && selectedVital?.steps !== undefined
              ? selectedVital.steps.toLocaleString("en-US")
              : "—",
          avg: avg30Steps !== null ? Math.round(avg30Steps).toLocaleString("en-US") : "—",
        },
      ],
    };
  }, [
    vitalsUpToSelected,
    workouts,
    selectedDate,
    selectedVital,
    adaptiveSleepNeedHours,
    scores.series,
    selectedDayScores.sleepPct,
  ]);

  const alertColor =
    earlyWarning.alertLevel === "warning"
      ? "var(--accent-danger)"
      : earlyWarning.alertLevel === "watch"
        ? "var(--accent-mustard)"
        : "var(--accent-olive)";

  const toggleBreakdown = (key: "sleep" | "recovery" | "strain") => {
    setActiveBreakdown((prev) => (prev === key ? null : key));
  };

  const desktopRingsRef = useRef<HTMLDivElement>(null);
  const mobileRingsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!activeBreakdown) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        desktopRingsRef.current?.contains(target) ||
        mobileRingsRef.current?.contains(target)
      ) {
        return;
      }
      setActiveBreakdown(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveBreakdown(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [activeBreakdown]);

  const sleep = selectedDayScores.sleepPct;
  const sleepColor =
    sleep === null
      ? "var(--ink-muted)"
      : sleep >= 80
        ? "var(--accent-olive)"
        : sleep >= 65
          ? "var(--accent-mustard)"
          : "var(--accent-danger)";

  const rec = selectedDayScores.recoveryPct;
  const recColor =
    rec === null
      ? "var(--ink-muted)"
      : rec >= 67
        ? "var(--accent-olive)"
        : rec >= 34
          ? "var(--accent-mustard)"
          : "var(--accent-danger)";

  const strain = selectedDayScores.strain;
  const strainPct = strain !== null ? Math.round((strain / 21) * 100) : 0;
  const strainColor =
    strain === null
      ? "var(--ink-muted)"
      : strain >= 15
        ? "var(--accent-mustard)"
        : "var(--data-strain)";

  const strainTargetRange = {
    minPct: (banisterTarget.recommendedStrainMin / 21) * 100,
    maxPct: (banisterTarget.recommendedStrainMax / 21) * 100,
    color: "var(--data-strain)",
  };

  const scoreRings = (
    <>
      <ScoreRing
        label="Sleep"
        value={sleep !== null ? String(sleep) : "—"}
        unit={sleep !== null ? "%" : undefined}
        pct={sleep ?? 0}
        color={sleepColor}
        active={activeBreakdown === "sleep"}
        onClick={() => toggleBreakdown("sleep")}
      />
      <ScoreRing
        label="Recovery"
        value={rec !== null ? String(rec) : "—"}
        unit={rec !== null ? "%" : undefined}
        pct={rec ?? 0}
        color={recColor}
        active={activeBreakdown === "recovery"}
        onClick={() => toggleBreakdown("recovery")}
      />
      <ScoreRing
        label="Strain"
        value={strain !== null ? strain.toFixed(1) : "—"}
        pct={strainPct}
        color={strainColor}
        targetRange={strainTargetRange}
        active={activeBreakdown === "strain"}
        onClick={() => toggleBreakdown("strain")}
      />
    </>
  );

  const breakdownPopover = activeBreakdown ? (
    <div
      role="dialog"
      aria-label={`${activeBreakdown} breakdown`}
      ref={(el) => {
        if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }}
      style={{ scrollMarginBottom: 86 }}
      className="glass-popover absolute left-1/2 top-[calc(100%+10px)] z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 p-4"
    >
      {activeBreakdown === "sleep" && (
        <>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="card-title">
              Sleep components · {selectedDate.slice(5)}
            </span>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile btn-icon"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.sleep.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-3 text-[13px]"
              >
                <span className="text-[var(--ink-secondary)]">{row.label}</span>
                <div className="flex items-center gap-3">
                  <TierPill tier={row.tier} />
                  <span className="w-11 text-right font-medium tabular-nums text-[var(--ink-primary)]">
                    {row.value}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activeBreakdown === "recovery" && (
        <>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="card-title">
              Recovery · {selectedDate.slice(5)} vs 30d
            </span>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile btn-icon"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.recovery.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-3 text-[13px]"
              >
                <span className="text-[var(--ink-secondary)]">{row.label}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <div className="text-right">
                    <div className="font-medium text-[var(--ink-primary)]">{row.value}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">30d {row.avg}</div>
                  </div>
                  {row.good !== null && (
                    <span
                      className="text-[11px]"
                      style={{
                        color: row.good ? "var(--data-positive)" : "var(--accent-mustard)",
                      }}
                    >
                      <span aria-hidden="true">{row.good ? "▲" : "▼"}</span>
                      <span className="sr-only">
                        {row.good ? "Better than 30-day average" : "Worse than 30-day average"}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activeBreakdown === "strain" && (
        <>
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="card-title">
                Strain · {selectedDate.slice(5)}
              </span>
              <span className="badge badge-strain tabular-nums">
                Target {banisterTarget.recommendedStrainMin}–{banisterTarget.recommendedStrainMax}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile btn-icon shrink-0"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.strain.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-3 text-[13px]"
              >
                <span className="text-[var(--ink-secondary)]">{row.label}</span>
                <div className="text-right tabular-nums">
                  <div className="font-medium text-[var(--ink-primary)]">{row.value}</div>
                  <div className="text-[11px] text-[var(--ink-muted)]">30d {row.avg}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        singleLine
        title="Overview"
        meta={
          storageMode === "local_demo" ? (
            <span
              className={`badge ${
                selectedDate === latestDate ? "max-[359px]:hidden" : "max-sm:hidden"
              }`}
            >
              Demo<span className="hidden md:inline"> data</span>
            </span>
          ) : null
        }
      >
        <HealthStatusBadge initialStatus={initialUserStatus} />
        <DayCalendarPicker
          selectedDate={selectedDate}
          latestDate={latestDate}
          earliestDate={earliestDate}
          onSelectDate={setSelectedDate}
          dayDots={dayDots}
        />
      </PageHeader>

      {/* Hero Bento — rings on phones; homepage-matched 3×2 metric grid + tall Thermal Health Age card from sm+ */}
      <section
        ref={mobileRingsRef}
        aria-label="Daily readiness, vitals, and Health Age"
        className="relative"
      >
        {/* Phones: three rings on one obsidian card */}
        <div className="glass-card anchor-card grid grid-cols-3 gap-2 px-3 py-4 sm:hidden">
          {scoreRings}
        </div>

        {/* Tablet & desktop: homepage-matched 3×2 metric bento + right Thermal Health Age column */}
        <div
          ref={desktopRingsRef}
          className="hidden gap-4 sm:grid xl:grid-cols-[minmax(0,1fr)_272px]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* 1. Recovery (Amber-sheen Obsidian Anchor Card) */}
            <ScoreCard
              label="Recovery"
              value={rec}
              unit="%"
              average7d={selectedDayScores.avg7dRecoveryPct}
              statusColor={recColor}
              days={spark.recovery}
              todayDate={todayDate}
              anchor
              sheen="var(--solar)"
              active={activeBreakdown === "recovery"}
              onClick={() => toggleBreakdown("recovery")}
            />

            {/* 2. HRV (14-day Sparkline Card) */}
            <SparklineCard
              label="HRV"
              value={selectedVital?.hrvRmssdMs ?? null}
              unit="ms"
              subtitle="Overnight · 14d trend"
              pipColor="var(--cobalt)"
              dotColor="var(--solar)"
              days={spark.hrv}
              todayDate={todayDate}
              href="/health"
            />

            {/* 3. Resting HR (14-day Sparkline Card) */}
            <SparklineCard
              label="Resting HR"
              value={selectedVital?.restingHrBpm ?? null}
              unit="bpm"
              subtitle="Overnight · 14d trend"
              pipColor="var(--vermilion)"
              dotColor="var(--vermilion)"
              days={spark.rhr}
              todayDate={todayDate}
              href="/health"
              invertDelta
            />

            {/* 4. Sleep (Cobalt-sheen Obsidian Anchor Card) */}
            <ScoreCard
              label="Sleep"
              value={sleep}
              unit="%"
              average7d={selectedDayScores.avg7dSleepPct}
              statusColor={sleepColor}
              days={spark.sleep}
              todayDate={todayDate}
              anchor
              sheen="var(--cobalt)"
              active={activeBreakdown === "sleep"}
              onClick={() => toggleBreakdown("sleep")}
            />

            {/* 5. Strain (Banister Target Band Card) */}
            <ScoreCard
              label="Strain"
              value={strain}
              unit="/ 21"
              average7d={selectedDayScores.avg7dStrain}
              statusColor={strainColor}
              days={spark.strain}
              todayDate={todayDate}
              target={{
                min: banisterTarget.recommendedStrainMin,
                max: banisterTarget.recommendedStrainMax,
              }}
              active={activeBreakdown === "strain"}
              onClick={() => toggleBreakdown("strain")}
            />

            {/* 6. Overnight Vitals + Illness Warning (Vermilion alert card when warning/watch/outliers active) */}
            {(() => {
              const hasIllnessAlert =
                earlyWarning.alertLevel !== "normal" ||
                earlyWarning.nightSignalStatus === "alert" ||
                earlyWarning.nightSignalStatus === "watch" ||
                earlyWarning.outlierCount > 0;
              const statusPill =
                earlyWarning.nightSignalStatus === "alert"
                  ? `${earlyWarning.consecutiveElevatedRhrNights}n RHR ↑`
                  : earlyWarning.nightSignalStatus === "watch"
                    ? "1n RHR ↑"
                    : earlyWarning.outlierCount > 0
                      ? `${earlyWarning.outlierCount} outside 60d`
                      : "All clear";

              return (
                <Link
                  href="/health"
                  className={`glass-card glass-card-interactive btn-tactile flex min-w-0 flex-col justify-between p-4 text-left lg:p-5 ${
                    hasIllnessAlert ? "vermilion-card" : ""
                  }`}
                >
                  <div>
                    <div className="flex min-h-6 items-center justify-between gap-2">
                      <span className="card-title inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-[3px]"
                          style={{
                            backgroundColor: hasIllnessAlert
                              ? "#fff0dc"
                              : "var(--accent-olive)",
                          }}
                        />
                        Overnight Vitals
                      </span>
                      <span
                        className={`badge ${
                          hasIllnessAlert
                            ? "border border-[rgba(255,240,220,0.25)] bg-[rgba(255,240,220,0.14)] text-[#fff0dc]"
                            : "badge-positive"
                        }`}
                      >
                        {statusPill}
                      </span>
                    </div>

                    <div
                      className={`mt-2 text-[12px] ${
                        hasIllnessAlert
                          ? "text-[rgba(255,240,220,0.8)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {earlyWarning.nightSignalStatus === "alert"
                        ? "Illness warning · sustained RHR elevation"
                        : earlyWarning.outlierCount > 0
                          ? "Outside personal 60d baseline"
                          : "All 5 overnight signals in range"}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 tabular-nums">
                    {earlyWarning.outliers.map((o) => {
                      const labelMap: Record<string, string> = {
                        hrv: "HRV",
                        rhr: "RHR",
                        temp: "Temp",
                        rr: "Resp",
                        spo2: "SpO2",
                      };
                      const shortLabel = labelMap[o.key] ?? o.label;
                      const formatted =
                        o.latest === null
                          ? "—"
                          : o.key === "temp"
                            ? `${o.latest >= 0 ? "+" : ""}${o.latest.toFixed(1)}`
                            : Number.isInteger(o.latest)
                              ? String(o.latest)
                              : o.latest.toFixed(1);
                      return (
                        <div key={o.key} className="min-w-0">
                          <div
                            className={`flex items-center gap-1.5 text-[11px] leading-none ${
                              hasIllnessAlert
                                ? "text-[rgba(255,240,220,0.72)]"
                                : "text-[var(--ink-muted)]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: o.isOutlier
                                  ? "#ff8f2b"
                                  : hasIllnessAlert
                                    ? "rgba(255,240,220,0.45)"
                                    : "var(--accent-olive)",
                              }}
                            />
                            {shortLabel}
                          </div>
                          <div className="mt-1 flex items-baseline gap-1">
                            <span
                              className={`text-[14px] font-semibold leading-none ${
                                o.isOutlier && !hasIllnessAlert
                                  ? "text-[var(--accent-danger)]"
                                  : hasIllnessAlert
                                    ? "text-[#fff0dc]"
                                    : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {formatted}
                            </span>
                            <span
                              className={`text-[11px] leading-none ${
                                hasIllnessAlert
                                  ? "text-[rgba(255,240,220,0.68)]"
                                  : "text-[var(--ink-muted)]"
                              }`}
                            >
                              {o.unit}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Link>
              );
            })()}
          </div>

          {/* Right Tall Thermal-Halftone Health Age Column */}
          <div className="glass-card thermal-card flex flex-col justify-between p-5">
            <Link href="/health-age" className="block">
              <div className="flex items-center justify-between gap-2">
                <span className="card-title inline-flex items-center gap-2 text-[#fff0dc]">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-[3px] bg-[#fff0dc]"
                  />
                  Health Age
                </span>
                <span className="badge border border-[rgba(255,240,220,0.22)] bg-[rgba(255,240,220,0.14)] text-[#fff0dc]">
                  Weekly
                </span>
              </div>
              <div className="mt-5 tabular-nums">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[36px] font-semibold leading-none tracking-[-0.03em] text-[#fff0dc]">
                    {healthAge.healthAge.toFixed(1)}
                  </span>
                  <span className="text-[13px] text-[rgba(255,240,220,0.75)]">yrs</span>
                </div>
                <div className="mt-2 text-[12px] text-[rgba(255,240,220,0.82)]">
                  {healthAge.deltaYears <= -0.1
                    ? `${Math.abs(healthAge.deltaYears).toFixed(1)} yrs younger`
                    : healthAge.deltaYears >= 0.1
                      ? `${healthAge.deltaYears.toFixed(1)} yrs older`
                      : "On chronological age"}
                  {" · "}Pace {healthAge.paceOfAging.toFixed(1)}×
                </div>
              </div>
            </Link>

            <div className="mt-6 rounded-[12px] border border-[rgba(255,240,220,0.18)] bg-[rgba(7,8,15,0.44)] p-3.5 backdrop-blur-md">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-semibold tracking-[-0.02em] text-[#fff0dc]">
                  {(() => {
                    const [y, m] = selectedDate.split("-").map(Number);
                    const names = [
                      "January", "February", "March", "April", "May", "June",
                      "July", "August", "September", "October", "November", "December",
                    ];
                    return (
                      <>
                        {names[(m ?? 1) - 1]}{" "}
                        <span className="font-normal opacity-70">{y}</span>
                      </>
                    );
                  })()}
                </span>
                <span className="font-mono text-[11px] text-[rgba(255,240,220,0.75)]">
                  {selectedVital?.steps
                    ? `${(selectedVital.steps / 1000).toFixed(1)}k steps`
                    : "Synced"}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-7 gap-1 text-center tabular-nums">
                {weekDays.map((d) => {
                  const isSel = d.date === selectedDate;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setSelectedDate(d.date)}
                      aria-pressed={isSel}
                      className={`flex h-7 items-center justify-center rounded-[7px] text-[11px] font-medium transition-colors ${
                        isSel
                          ? "bg-[#fff0dc] font-semibold text-[#07080f]"
                          : "text-[rgba(255,240,220,0.75)] hover:bg-[rgba(255,240,220,0.12)]"
                      }`}
                    >
                      {Number(d.date.slice(8))}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedVital?.sleepEfficiencyPct !== null &&
                  selectedVital?.sleepEfficiencyPct !== undefined && (
                    <span className="rounded-full border border-[rgba(255,240,220,0.2)] bg-[rgba(255,240,220,0.1)] px-2.5 py-0.5 font-mono text-[11px] text-[#fff0dc]">
                      Eff {Math.round(selectedVital.sleepEfficiencyPct)}%
                    </span>
                  )}
                {selectedNutrition.calories > 0 && (
                  <span className="rounded-full border border-[rgba(255,240,220,0.2)] bg-[rgba(255,240,220,0.1)] px-2.5 py-0.5 font-mono text-[11px] text-[#fff0dc]">
                    {selectedNutrition.calories.toLocaleString("en-US")} kcal
                  </span>
                )}
                <span className="rounded-full border border-[rgba(255,240,220,0.2)] bg-[rgba(255,240,220,0.1)] px-2.5 py-0.5 font-mono text-[11px] text-[#fff0dc]">
                  {dayActivities.length}{" "}
                  {dayActivities.length === 1 ? "activity" : "activities"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {breakdownPopover}
      </section>

      {/* Mobile-only Overnight Vitals compact strip (desktop has it inside the 3×2 bento above) */}
      <section
        aria-label="Overnight vitals"
        className="glass-card flex flex-col gap-3 px-4 py-3 sm:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: alertColor }}
              aria-hidden="true"
            />
            <h2 className="card-title whitespace-nowrap">
              Overnight Vitals
            </h2>
          </div>
          <div className="flex items-center gap-2 whitespace-nowrap text-[11px] leading-none">
            <span
              className="font-medium tabular-nums"
              style={{
                color:
                  earlyWarning.outlierCount > 0 ? alertColor : "var(--accent-olive)",
              }}
            >
              {earlyWarning.outlierCount > 0
                ? `${earlyWarning.outlierCount} outside 60d range`
                : "Typical"}
            </span>
            {earlyWarning.nightSignalStatus === "alert" && (
              <span className="badge badge-danger -my-1">
                {earlyWarning.consecutiveElevatedRhrNights}n RHR ↑
              </span>
            )}
          </div>
        </div>

        {earlyWarning.outliers.length > 0 && (
          <OvernightVitalsRow outliers={earlyWarning.outliers} />
        )}
      </section>

      {/* Daily Overview: Sleep + Activities with Strain */}
      <section aria-label="Daily sleep and activities" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Sleep */}
        <div className="glass-card min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BedDouble className="h-4 w-4 shrink-0 text-[var(--data-sleep)]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="card-title">
                Sleep
              </h2>
            </div>
            {selectedVital?.sleepDurationMin ? (
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-[15px] font-medium leading-none text-[var(--ink-primary)]">
                  {formatHoursMinWords(selectedVital.sleepDurationMin)}
                </span>
                {selectedVital.sleepEfficiencyPct !== null && (
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    {selectedVital.sleepEfficiencyPct}% eff
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {selectedVital?.sleepDurationMin ? (
            <div className="mt-4">
              <SleepHypnogram
                deep={selectedVital.sleepDeepMin ?? 0}
                rem={selectedVital.sleepRemMin ?? 0}
                light={selectedVital.sleepLightMin ?? 0}
                awake={selectedVital.sleepAwakeMin ?? 0}
                bedtimeMin={selectedVital.bedtimeMinFromMidnight}
                wakeMin={selectedVital.wakeMinFromMidnight}
              />
            </div>
          ) : (
            <div className="empty-state">No sleep recorded for this day.</div>
          )}
        </div>

        {/* Activities */}
        <div className="glass-card flex min-w-0 flex-col p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Flame className="h-4 w-4 text-[var(--data-strain)]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="card-title">
                Activities
              </h2>
            </div>
            <div className="flex items-center gap-2.5 tabular-nums">
              {selectedVital?.steps !== null && selectedVital?.steps !== undefined && (
                <div className="inline-flex items-baseline gap-1.5" aria-label={`${selectedVital.steps.toLocaleString("en-US")} steps`}>
                  <Footprints
                    className="h-3.5 w-3.5 shrink-0 self-center text-[var(--ink-muted)]"
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                  <span className="text-[15px] font-medium leading-none text-[var(--ink-primary)]">
                    {selectedVital.steps.toLocaleString("en-US")}
                  </span>
                  <span className="text-[11px] text-[var(--ink-muted)]">steps</span>
                </div>
              )}
              {dayActivities.length > 4 && (
                <span className="text-[11px] text-[var(--ink-muted)]">
                  · {dayActivities.length}
                </span>
              )}
            </div>
          </div>

          {dayActivities.length > 0 && (
            <div
              className="-mx-2 mt-2 max-h-[236px] divide-y divide-[var(--border-subtle)] overflow-y-auto overscroll-contain"
            >
              {dayActivities.map(({ workout: w, strain, profile: actProfile }) => {
                const isNap = actProfile.id === "nap";
                const isRecovery = actProfile.isRecoveryModality;
                const isStrength = w.category === "strength";
                const metaParts: string[] = [`${w.durationMin} min`];
                if (!isNap) {
                  if (w.distanceKm) metaParts.push(`${w.distanceKm} km`);
                  if (w.totalSets) metaParts.push(`${w.totalSets} sets`);
                  if (w.avgHrBpm) metaParts.push(`${w.avgHrBpm} bpm avg`);
                  if (w.activeKcal && !isRecovery) metaParts.push(`${w.activeKcal} kcal`);
                }
                const timeRange = isNap
                  ? `${formatClockIso(w.startedAt)} → ${formatClockIso(w.endedAt)}`
                  : formatClockIso(w.startedAt);

                return (
                  <div
                    key={w.id}
                    className="row-hover px-2 py-2 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3 sm:gap-3">
                      <Link
                        href={isNap ? "/sleep" : "/fitness"}
                        className="flex min-w-0 flex-1 items-center gap-3 pointer-coarse:min-h-11"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--ink-secondary)]">
                          {isNap ? (
                            <Moon className="h-4 w-4 text-[var(--data-rest)]" strokeWidth={1.7} />
                          ) : isStrength ? (
                            <Dumbbell className="h-4 w-4" strokeWidth={1.7} />
                          ) : (
                            <Activity className="h-4 w-4" strokeWidth={1.7} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                            {w.title}
                          </div>
                          <div className="truncate text-[12px] tabular-nums text-[var(--ink-muted)]">
                            {timeRange} · {metaParts.join(" · ")}
                          </div>
                        </div>
                      </Link>

                      <div className="flex shrink-0 items-center gap-2">
                        {!isNap && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingActivityId((cur) => (cur === w.id ? null : w.id))
                            }
                            aria-label={`Change activity type for ${w.title}`}
                            title="Change activity type"
                            className="btn-tactile btn-icon"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.7} />
                          </button>
                        )}

                        {isNap ? (
                          <span className="badge badge-rest">Rest</span>
                        ) : isRecovery ? (
                          <span className="badge badge-positive">Recovery</span>
                        ) : (
                          <span className="badge badge-strain tabular-nums">
                            Strain
                            <span className="text-[13px] font-semibold">{strain.toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {editingActivityId === w.id && !isNap && (
                      <div className="mt-3 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                        <select
                          aria-label={`Reclassify ${w.title}`}
                          value={w.activityType ?? actProfile.id}
                          disabled={reclassifyingId === w.id}
                          onChange={(e) => handleReclassify(w.id, e.target.value)}
                          className="field flex-1"
                        >
                          {ACTIVITY_GROUPS.map((grp) => (
                            <optgroup key={grp} label={grp}>
                              {ACTIVITY_CATALOG.filter((a) => a.group === grp && a.id !== "nap").map(
                                (a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.label}
                                  </option>
                                ),
                              )}
                            </optgroup>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setEditingActivityId(null)}
                          className="btn-tactile btn btn-secondary btn-sm"
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Nutrition Snapshot (Macros & Net Energy) */}
      <section
        aria-label="Nutrition summary"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        {/* 1. Macros & Calories Dot Matrix */}
        <div className="glass-card flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="card-title">Macros &amp; calories</h2>
              <div className="mt-1 text-[12px] tabular-nums text-[var(--ink-muted)]">
                {selectedNutrition.calories.toLocaleString("en-US")} /{" "}
                {selectedNutrition.calTarget.toLocaleString("en-US")} kcal
                {" · "}
                {selectedNutrition.calLeft >= 0
                  ? `${selectedNutrition.calLeft.toLocaleString("en-US")} left`
                  : `+${Math.abs(selectedNutrition.calLeft).toLocaleString("en-US")} over`}
              </div>
            </div>

            <SegmentedControl
              label="Macro units"
              options={[
                { key: "g", label: "g" },
                { key: "%", label: "%" },
              ]}
              value={macroUnitMode}
              onChange={setMacroUnitMode}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 sm:gap-4">
            <OverviewMacroDots
              label="Fat"
              valueG={selectedNutrition.fat}
              targetG={selectedNutrition.fatTarget}
              pctOfCalories={selectedNutrition.fatPct}
              mode={macroUnitMode}
              color="var(--macro-fat)"
            />
            <OverviewMacroDots
              label="Carbs"
              valueG={selectedNutrition.carbs}
              targetG={selectedNutrition.carbsTarget}
              pctOfCalories={selectedNutrition.carbsPct}
              mode={macroUnitMode}
              color="var(--macro-carbs)"
            />
            <OverviewMacroDots
              label="Protein"
              valueG={selectedNutrition.protein}
              targetG={selectedNutrition.proteinTarget}
              pctOfCalories={selectedNutrition.proteinPct}
              mode={macroUnitMode}
              color="var(--macro-protein)"
            />
          </div>
        </div>

        {/* 2. Net Energy Balance */}
        <div className="glass-card flex flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="card-title">Net energy</h2>
              <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                {adaptiveTdee.stage === "personalized"
                  ? "Personalized"
                  : `${adaptiveTdee.loggedDaysUsed}d`}
              </span>
            </div>

            <div className="kpi mt-3 tabular-nums">
              {selectedNutrition.netEnergy > 0 ? "+" : ""}
              {selectedNutrition.netEnergy.toLocaleString("en-US")}{" "}
              <span className="kpi-unit tracking-normal">kcal</span>
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px] tabular-nums">
              <span className="inline-flex items-center gap-1 text-[var(--data-burn)]">
                <Flame className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">Burned</span>
                {adaptiveTdee.estimatedTdee.toLocaleString("en-US")}
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--data-strain)]">
                <Utensils className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">Eaten</span>
                {selectedNutrition.calories.toLocaleString("en-US")}
              </span>
            </div>

            <div className="mt-4">
              <div className="relative h-2 w-full rounded-full bg-gradient-to-r from-[var(--energy-deficit)] via-[var(--energy-even)] via-50% to-[var(--energy-surplus)]">
                <span
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
                  style={{ left: `${selectedNutrition.netMarkerPct}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
                <span>−1.2k</span>
                <span>0</span>
                <span>+1.2k</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <WeekMatrix
        days={weekDays}
        latestDate={latestDate}
        todayDate={todayDate}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
      />
    </div>
  );
}
