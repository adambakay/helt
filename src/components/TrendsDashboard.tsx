"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BedDouble,
  Droplets,
  Dumbbell,
  Flame,
  Heart,
  Moon,
  Pencil,
  Thermometer,
  Utensils,
  Wind,
  X,
} from "lucide-react";
import { DayCalendarPicker, type DayScoreDot } from "@/components/DayCalendarPicker";
import { HealthAgeCard } from "@/components/HealthAgeCard";
import { HealthStatusBadge } from "@/components/HealthStatusBadge";
import {
  computeAdaptiveSleepNeedHours,
  computeDailyHealthScores,
  computeEarlyWarningStatus,
  computeHealthAge,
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
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function computeSingleWorkoutStrain(w: Workout): number {
  const profile = resolveActivityProfile(w);
  if (profile.strainMultiplier <= 0) return 0;
  let trimp = 0;
  if (w.hrZones) {
    trimp =
      (w.hrZones.z1 * 1 +
        w.hrZones.z2 * 2 +
        w.hrZones.z3 * 3 +
        w.hrZones.z4 * 4 +
        w.hrZones.z5 * 5) *
      profile.strainMultiplier;
  } else if (w.durationMin > 0) {
    trimp =
      w.durationMin *
      (w.category === "cardio" ? 1.8 : 1.1) *
      profile.strainMultiplier;
  }
  const workingSets = w.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.type !== "warmup").length,
    0,
  );
  const muscularLoad = workingSets * 1.4;
  const totalLoad = trimp + muscularLoad;
  if (totalLoad <= 0) return 0;
  return round1(Math.max(0.1, Math.min(21, 21 * (1 - Math.exp(-totalLoad / 160)))));
}

function TierPill({ tier }: { tier: "poor" | "sufficient" | "optimal" }) {
  return (
    <div className="flex items-center gap-1" aria-label={tier}>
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
          backgroundColor: tier === "optimal" ? "#43d98d" : "var(--border-strong)",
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
  const targetColor = targetRange?.color ?? "#5fa8ff";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className="btn-tactile group flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[8px] px-1 py-0.5"
    >
      <div
        className={`relative flex h-[88px] w-[88px] items-center justify-center transition-transform duration-200 lg:h-[68px] lg:w-[68px] ${
          active ? "scale-[1.03]" : ""
        }`}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
          {/* Single clean base track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--bg-elevated)"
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
              strokeOpacity={0.34}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${(tSpan / 100) * circ} ${circ}`}
              strokeDashoffset={-(tMin / 100) * circ}
            />
          )}

          {/* Active progress arc with subtle luminous depth */}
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
            style={{
              filter: `drop-shadow(0 0 4px color-mix(in oklab, ${color} 50%, transparent))`,
            }}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute inset-0 flex items-center justify-center tabular-nums">
          <div className="inline-flex items-baseline leading-none">
            <span className="text-[19px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink-primary)] lg:text-[15.5px]">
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
        className={`text-[12px] font-medium transition-colors lg:text-[11px] ${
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
  const iconMap: Record<string, typeof Activity> = {
    hrv: Activity,
    rhr: Heart,
    temp: Thermometer,
    rr: Wind,
    spo2: Droplets,
  };

  // Phone columns are ~60px wide, so they use a short name in place of the icon.
  const shortLabel: Record<string, string> = {
    rhr: "RHR",
    temp: "Temp",
    rr: "Resp",
  };

  return (
    <div className="-mx-1.5 grid grid-cols-5 tabular-nums md:mx-0 md:divide-x md:divide-[var(--border-subtle)] lg:flex-1 lg:border-l lg:border-[var(--border-subtle)]">
      {outliers.map((o) => {
        const Icon = iconMap[o.key] ?? Activity;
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
            <div className="flex items-center gap-1.5 text-[11px] leading-none text-[var(--ink-secondary)] md:text-[12px]">
              <Icon
                className="hidden h-3.5 w-3.5 shrink-0 md:block"
                strokeWidth={1.7}
                style={{
                  color: o.isOutlier ? "var(--accent-danger)" : "var(--ink-muted)",
                }}
                aria-hidden="true"
              />
              <span className="md:hidden">{shortLabel[o.key] ?? o.label}</span>
              <span className="hidden whitespace-nowrap md:inline">{o.label}</span>
            </div>

            <div className="flex flex-col items-center gap-1.5 whitespace-nowrap leading-none md:flex-row md:items-baseline md:gap-2">
              <span className="inline-flex items-baseline gap-px min-[360px]:gap-0.5 md:gap-1">
                <span className="text-[14px] font-medium leading-none text-[var(--ink-primary)] md:text-[16px]">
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
    { key: "awake", label: "Awake", min: awake, color: "#f085a8", y: 18 },
    { key: "rem", label: "REM", min: rem, color: "#7fd4ff", y: 60 },
    { key: "light", label: "Light", min: light, color: "#6d9aff", y: 102 },
    { key: "deep", label: "Deep", min: deep, color: "#9c7cf8", y: 144 },
  ];
  const laneY = Object.fromEntries(lanes.map((l) => [l.key, l.y])) as Record<StageKey, number>;
  const laneColor = Object.fromEntries(lanes.map((l) => [l.key, l.color])) as Record<StageKey, string>;

  // Horizontal geometry is in percentages and vertical in px, so the timeline keeps
  // one height and true 12px labels at every card width.
  const trackH = 16;
  const svgH = 160;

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
                backgroundColor: lit ? color : "var(--border-strong)",
                opacity: lit ? 0.92 : 0.22,
              }}
            />
          );
        })}
      </div>
      <div className="tabular-nums">
        <div className="text-[14px] font-medium leading-tight text-[var(--ink-primary)] sm:text-[15px]">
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
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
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
              ? selectedVital.steps.toLocaleString()
              : "—",
          avg: avg30Steps !== null ? Math.round(avg30Steps).toLocaleString() : "—",
        },
      ],
    };
  }, [
    vitalsUpToSelected,
    initialWorkouts,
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
        ? "#3dd6c8"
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
        : "#5fa8ff";

  const strainTargetRange = {
    minPct: (banisterTarget.recommendedStrainMin / 21) * 100,
    maxPct: (banisterTarget.recommendedStrainMax / 21) * 100,
    color: "#5fa8ff",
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
        value={strain !== null ? String(strain) : "—"}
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
      className="glass-popover absolute left-1/2 top-[calc(100%+10px)] z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 rounded-[10px] p-4 sm:p-5"
    >
      {activeBreakdown === "sleep" && (
        <>
          <div className="mb-3 flex items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
            <span className="font-medium uppercase tracking-[0.06em]">
              Sleep components · {selectedDate.slice(5)}
            </span>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.sleep.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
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
          <div className="mb-3 flex items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
            <span className="font-medium uppercase tracking-[0.06em]">
              Recovery · {selectedDate.slice(5)} vs 30d
            </span>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.recovery.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
              >
                <span className="text-[var(--ink-secondary)]">{row.label}</span>
                <div className="flex items-center gap-2.5 tabular-nums">
                  <div className="text-right">
                    <div className="font-medium text-[var(--ink-primary)]">{row.value}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">30d {row.avg}</div>
                  </div>
                  {row.good !== null && (
                    <span
                      className="text-[11px]"
                      style={{
                        color: row.good ? "#43d98d" : "var(--accent-mustard)",
                      }}
                    >
                      {row.good ? "▲" : "▼"}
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
          <div className="mb-3 flex items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium uppercase tracking-[0.06em]">
                Strain · {selectedDate.slice(5)}
              </span>
              <span className="rounded-full bg-[color-mix(in_oklab,#5fa8ff_15%,transparent)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#5fa8ff]">
                Target {banisterTarget.recommendedStrainMin}–{banisterTarget.recommendedStrainMax}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveBreakdown(null)}
              aria-label="Close breakdown"
              className="btn-tactile inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {breakdowns.strain.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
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
      <header className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <h1 className="text-[24px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
            Overview
          </h1>
          {storageMode === "local_demo" && (
            <span
              className={`shrink-0 rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)] ${
                selectedDate === latestDate ? "max-[359px]:hidden" : "max-sm:hidden"
              }`}
            >
              Demo<span className="hidden md:inline"> data</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <HealthStatusBadge initialStatus={initialUserStatus} />
          <DayCalendarPicker
            selectedDate={selectedDate}
            latestDate={latestDate}
            earliestDate={earliestDate}
            onSelectDate={setSelectedDate}
            dayDots={dayDots}
          />
        </div>
      </header>

      {/* Sleep, Recovery & Strain — 3 circular rings on phone, 3 wide score cards on desktop, floating breakdown popover */}
      <section
        ref={mobileRingsRef}
        aria-label="Sleep, recovery, and strain"
        className="relative"
      >
        {/* Mobile: 3 circular rings side-by-side */}
        <div className="mx-auto grid max-w-[480px] grid-cols-3 gap-2 sm:hidden">{scoreRings}</div>

        {/* Desktop & Tablet: 3 wide score cards */}
        <div
          ref={desktopRingsRef}
          className="hidden gap-3 sm:grid sm:grid-cols-3 sm:gap-4"
        >
          <button
            type="button"
            onClick={() => toggleBreakdown("sleep")}
            aria-expanded={activeBreakdown === "sleep"}
            className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:p-5 ${
              activeBreakdown === "sleep" ? "ring-1 ring-[var(--border-strong)]" : ""
            }`}
            style={{
              backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${sleepColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Sleep</span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3">
              <span
                className="text-[28px] font-medium leading-none tracking-[-0.03em] sm:text-[34px]"
                style={{ color: sleep !== null ? sleepColor : "var(--ink-primary)" }}
              >
                {sleep ?? "—"}
              </span>
              <span className="text-[13px] text-[var(--ink-muted)]">%</span>
              {selectedDayScores.avg7dSleepPct !== null && (
                <span className="ml-auto text-[11px] text-[var(--ink-muted)]">
                  7d avg {selectedDayScores.avg7dSleepPct}%
                </span>
              )}
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
              <div
                className="h-full rounded-full"
                style={{ width: `${sleep ?? 0}%`, backgroundColor: sleepColor }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => toggleBreakdown("recovery")}
            aria-expanded={activeBreakdown === "recovery"}
            className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:p-5 ${
              activeBreakdown === "recovery" ? "ring-1 ring-[var(--border-strong)]" : ""
            }`}
            style={{
              backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${recColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Recovery</span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3">
              <span
                className="text-[28px] font-medium leading-none tracking-[-0.03em] sm:text-[34px]"
                style={{ color: rec !== null ? recColor : "var(--ink-primary)" }}
              >
                {rec ?? "—"}
              </span>
              <span className="text-[13px] text-[var(--ink-muted)]">%</span>
              {selectedDayScores.avg7dRecoveryPct !== null && (
                <span className="ml-auto text-[11px] text-[var(--ink-muted)]">
                  7d avg {selectedDayScores.avg7dRecoveryPct}%
                </span>
              )}
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
              <div
                className="h-full rounded-full"
                style={{ width: `${rec ?? 0}%`, backgroundColor: recColor }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => toggleBreakdown("strain")}
            aria-expanded={activeBreakdown === "strain"}
            className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:p-5 ${
              activeBreakdown === "strain" ? "ring-1 ring-[var(--border-strong)]" : ""
            }`}
            style={{
              backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${strainColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Strain</span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3">
              <span
                className="text-[28px] font-medium leading-none tracking-[-0.03em] sm:text-[34px]"
                style={{ color: strain !== null ? strainColor : "var(--ink-primary)" }}
              >
                {strain ?? "—"}
              </span>
              <span className="text-[13px] text-[var(--ink-muted)]">/ 21</span>
              {selectedDayScores.avg7dStrain !== null && (
                <span className="ml-auto text-[11px] text-[var(--ink-muted)]">
                  7d avg {selectedDayScores.avg7dStrain}
                </span>
              )}
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
              <div
                className="absolute inset-y-0 rounded-full bg-[#5fa8ff]/25"
                style={{
                  left: `${(banisterTarget.recommendedStrainMin / 21) * 100}%`,
                  width: `${((banisterTarget.recommendedStrainMax - banisterTarget.recommendedStrainMin) / 21) * 100}%`,
                }}
              />
              <div
                className="relative h-full rounded-full"
                style={{ width: `${strainPct}%`, backgroundColor: strainColor }}
              />
            </div>
          </button>
        </div>

        {breakdownPopover}
      </section>

      {/* Overnight Vitals: one-row telemetry strip on desktop, title over five columns below lg */}
      <section
        aria-label="Overnight vitals"
        className="glass-card flex flex-col gap-3 rounded-[7px] px-4 py-3 lg:flex-row lg:items-center lg:gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 lg:shrink-0 lg:flex-col lg:items-start lg:justify-center lg:gap-1.5">
          <div className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: alertColor }}
              aria-hidden="true"
            />
            <h2 className="whitespace-nowrap text-[14px] font-medium leading-none text-[var(--ink-primary)]">
              Overnight Vitals
            </h2>
          </div>
          <div className="flex items-center gap-2 whitespace-nowrap text-[11px] leading-none lg:pl-4">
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
              <span className="rounded-[4px] bg-[var(--accent-danger-soft)] px-1.5 py-0.5 font-medium text-[var(--accent-danger)]">
                <span className="sm:hidden lg:inline xl:hidden">
                  {earlyWarning.consecutiveElevatedRhrNights}n RHR ↑
                </span>
                <span className="hidden sm:inline lg:hidden xl:inline">
                  {earlyWarning.consecutiveElevatedRhrNights} nights elevated RHR
                </span>
              </span>
            )}
            {earlyWarning.nightSignalStatus === "watch" && (
              <span className="hidden rounded-[4px] bg-[color-mix(in_oklab,var(--accent-mustard)_14%,transparent)] px-1.5 py-0.5 text-[var(--accent-mustard)] sm:inline">
                <span className="hidden lg:inline xl:hidden">1n RHR ↑</span>
                <span className="lg:hidden xl:inline">1 night elevated RHR</span>
              </span>
            )}
          </div>
        </div>

        {earlyWarning.outliers.length > 0 && (
          <OvernightVitalsRow outliers={earlyWarning.outliers} />
        )}
      </section>

      {/* Daily Tracked Overview: Sleep + Activities with Strain */}
      <section aria-label="Daily tracked sleep and activities" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Sleep tracked */}
        <div className="glass-card min-w-0 rounded-[7px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BedDouble className="h-4 w-4 text-[#3dd6c8]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="text-[14px] font-medium text-[var(--ink-primary)]">
                Sleep tracked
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
            <div className="mt-3.5">
              <SleepHypnogram
                deep={selectedVital.sleepDeepMin ?? 0}
                rem={selectedVital.sleepRemMin ?? 0}
                light={selectedVital.sleepLightMin ?? 0}
                awake={selectedVital.sleepAwakeMin ?? 0}
                bedtimeMin={selectedVital.bedtimeMinFromMidnight}
                wakeMin={selectedVital.wakeMinFromMidnight}
              />
            </div>
          ) : null}
        </div>

        {/* Activities tracked */}
        <div className="glass-card flex min-w-0 flex-col rounded-[7px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 text-[#5fa8ff]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="text-[14px] font-medium text-[var(--ink-primary)]">
                Activities tracked
              </h2>
            </div>
            {dayActivities.length > 4 && (
              <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                {dayActivities.length} activities
              </span>
            )}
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
                    <div className="flex items-center justify-between gap-2.5 sm:gap-3">
                      <Link
                        href={isNap ? "/sleep" : "/fitness"}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--ink-secondary)]">
                          {isNap ? (
                            <Moon className="h-4 w-4 text-[#a8a9fc]" strokeWidth={1.7} />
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

                      <div className="flex shrink-0 items-center gap-1.5">
                        {!isNap && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingActivityId((cur) => (cur === w.id ? null : w.id))
                            }
                            aria-label={`Change activity type for ${w.title}`}
                            title="Change activity type"
                            className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-[4px] border border-transparent text-[var(--ink-muted)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.7} />
                          </button>
                        )}

                        {isNap ? (
                          <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#a8a9fc_16%,transparent)] px-2.5 py-0.5 text-right">
                            <span className="text-[12px] font-medium text-[#a8a9fc]">Rest</span>
                          </div>
                        ) : isRecovery ? (
                          <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#22a176_16%,transparent)] px-2.5 py-0.5 text-right">
                            <span className="text-[12px] font-medium text-[#22a176]">Recovery</span>
                          </div>
                        ) : (
                          <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#5fa8ff_16%,transparent)] px-2.5 py-0.5 text-right tabular-nums">
                            <span className="text-[11px] text-[#5fa8ff]">Strain </span>
                            <span className="text-[13px] font-semibold text-[#5fa8ff]">
                              {strain.toFixed(1)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {editingActivityId === w.id && !isNap && (
                      <div className="mt-2.5 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <select
                          aria-label={`Reclassify ${w.title}`}
                          value={w.activityType ?? actProfile.id}
                          disabled={reclassifyingId === w.id}
                          onChange={(e) => handleReclassify(w.id, e.target.value)}
                          className="h-8 flex-1 cursor-pointer rounded-[4px] border border-[var(--border-line)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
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
                          className="btn-tactile h-8 rounded-[4px] border border-[var(--border-line)] bg-[var(--bg-surface)] px-2.5 text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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

      {/* Nutrition Snapshot (Macros & Net Energy) + Compact Health Age */}
      <section
        aria-label="Nutrition summary and Health Age"
        className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12"
      >
        {/* 1. Macros & Calories Dot Matrix */}
        <div className="glass-card flex flex-col justify-between rounded-[7px] p-4 sm:p-5 md:col-span-2 lg:col-span-5 xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-medium text-[var(--ink-secondary)]">
                Macros &amp; calories
              </div>
              <div className="mt-0.5 text-[12px] tabular-nums text-[var(--ink-muted)]">
                {selectedNutrition.calories.toLocaleString()} /{" "}
                {selectedNutrition.calTarget.toLocaleString()} kcal
                {" · "}
                {selectedNutrition.calLeft >= 0
                  ? `${selectedNutrition.calLeft.toLocaleString()} left`
                  : `+${Math.abs(selectedNutrition.calLeft).toLocaleString()} over`}
              </div>
            </div>

            <div className="glass-pill-track inline-flex rounded-full p-0.5 text-[11px]">
              {(["g", "%"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMacroUnitMode(m)}
                  className={`rounded-full px-2.5 py-1 font-medium ${
                    macroUnitMode === m
                      ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                      : "text-[var(--ink-secondary)]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-4">
            <OverviewMacroDots
              label="Fat"
              valueG={selectedNutrition.fat}
              targetG={selectedNutrition.fatTarget}
              pctOfCalories={selectedNutrition.fatPct}
              mode={macroUnitMode}
              color="#7b8ff7"
            />
            <OverviewMacroDots
              label="Carbs"
              valueG={selectedNutrition.carbs}
              targetG={selectedNutrition.carbsTarget}
              pctOfCalories={selectedNutrition.carbsPct}
              mode={macroUnitMode}
              color="#ebb057"
            />
            <OverviewMacroDots
              label="Protein"
              valueG={selectedNutrition.protein}
              targetG={selectedNutrition.proteinTarget}
              pctOfCalories={selectedNutrition.proteinPct}
              mode={macroUnitMode}
              color="#eb6fa2"
            />
          </div>
        </div>

        {/* 2. Net Energy Balance */}
        <div className="glass-card flex flex-col justify-between rounded-[7px] p-4 sm:p-5 md:col-span-1 lg:col-span-3 xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                Net energy
              </span>
              <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                {adaptiveTdee.stage === "personalized"
                  ? "Personalized"
                  : `${adaptiveTdee.loggedDaysUsed}d`}
              </span>
            </div>

            <div className="mt-3 text-[28px] font-light leading-none tabular-nums tracking-[-0.02em] text-[var(--ink-primary)]">
              {selectedNutrition.netEnergy > 0 ? "+" : ""}
              {selectedNutrition.netEnergy.toLocaleString()}{" "}
              <span className="text-[13px] text-[var(--ink-muted)]">kcal</span>
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px] tabular-nums">
              <span className="inline-flex items-center gap-1 text-[#f2994a]">
                <Flame className="h-3.5 w-3.5" strokeWidth={1.8} />
                {adaptiveTdee.estimatedTdee.toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1 text-[#5fa8ff]">
                <Utensils className="h-3.5 w-3.5" strokeWidth={1.8} />
                {selectedNutrition.calories.toLocaleString()}
              </span>
            </div>

            <div className="mt-4">
              <div className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-[#eb6a34] via-[#f2c97d] via-50% to-[#6e8cf7]">
                <span
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ink-primary)] bg-[var(--bg-canvas)] shadow"
                  style={{ left: `${selectedNutrition.netMarkerPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
                <span>-1.2k</span>
                <span>0</span>
                <span>+1.2k</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Compact Weekly Health Age */}
        <div className="md:col-span-1 lg:col-span-4 [&>section]:p-4 sm:[&>section]:p-5">
          <HealthAgeCard
            summary={healthAge}
            profile={profile}
            onProfileChange={setProfile}
            compact
          />
        </div>
      </section>
    </div>
  );
}
