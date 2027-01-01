"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, BedDouble, Dumbbell, Flame, Moon } from "lucide-react";
import { DayCalendarPicker, type DayScoreDot } from "@/components/DayCalendarPicker";
import { HealthAgeCard } from "@/components/HealthAgeCard";
import { HealthStatusBadge } from "@/components/HealthStatusBadge";
import {
  computeAdaptiveSleepNeedHours,
  computeDailyHealthScores,
  computeEarlyWarningStatus,
  computeHealthAge,
  computeMetricStats,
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
  computeBanisterStrainTarget,
  computeMultivariateAnomaly,
} from "@/lib/ml-engine";
import type {
  DailyVital,
  MetricTrendStats,
  UserHealthStatus,
  UserProfile,
  Workout,
} from "@/types/health";

type ActiveBreakdown = "sleep" | "recovery" | "strain" | null;

function formatDelta(stats: MetricTrendStats): string {
  if (stats.delta30dVsPrior30d === null) return "—";
  const sign = stats.delta30dVsPrior30d > 0 ? "+" : "";
  return `${sign}${stats.delta30dVsPrior30d} ${stats.unit}`;
}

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

function StatCard({
  stats,
  accent,
}: {
  stats: MetricTrendStats;
  accent: string;
}) {
  return (
    <div
      className="glass-card glass-card-interactive overflow-hidden rounded-[7px] p-4 sm:rounded-[7px] sm:p-6"
      style={{
        backgroundImage: `radial-gradient(140px 90px at 94% 12%, color-mix(in oklab, ${accent} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium text-[var(--ink-secondary)]">
          {stats.metric}
        </span>
        <span
          className="h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]"
          style={{ backgroundColor: accent, color: accent }}
          aria-hidden="true"
        />
      </div>

      <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3.5 sm:gap-1.5">
        <span className="text-[26px] font-light leading-none tracking-[-0.025em] text-[var(--ink-primary)] sm:text-[34px]">
          {stats.avg30d ?? "—"}
        </span>
        <span className="text-[12px] text-[var(--ink-muted)] sm:text-[13px]">
          {stats.unit}
        </span>
        <span className="ml-auto hidden text-[11px] text-[var(--ink-muted)] sm:inline">
          30d avg
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-[11px] tabular-nums text-[var(--ink-secondary)] sm:mt-4 sm:pt-3 sm:text-[12px]">
        <span>
          {stats.baselineP10 ?? "—"}–{stats.baselineP90 ?? "—"}
        </span>
        <span>{formatDelta(stats)}</span>
      </div>
    </div>
  );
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

export function TrendsDashboard({
  initialVitals,
  initialWorkouts = [],
  initialUserStatus,
  initialProfile,
  storageMode,
}: {
  initialVitals: DailyVital[];
  initialWorkouts?: Workout[];
  initialUserStatus: UserHealthStatus;
  initialProfile: UserProfile;
  storageMode: "postgres" | "local_demo";
}) {
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [reclassifyingId, setReclassifyingId] = useState<string | null>(null);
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

  const multivariateAnomaly = useMemo(
    () => computeMultivariateAnomaly(vitalsUpToSelected),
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

  const hrvStats = useMemo(
    () => computeMetricStats(initialVitals, "HRV", "ms", (v) => v.hrvRmssdMs),
    [initialVitals],
  );
  const rhrStats = useMemo(
    () => computeMetricStats(initialVitals, "Resting HR", "bpm", (v) => v.restingHrBpm),
    [initialVitals],
  );
  const respStats = useMemo(
    () =>
      computeMetricStats(initialVitals, "Respiratory rate", "rpm", (v) => v.respiratoryRateRpm),
    [initialVitals],
  );
  const spo2Stats = useMemo(
    () => computeMetricStats(initialVitals, "SpO2", "%", (v) => v.spo2Pct),
    [initialVitals],
  );

  const alertColor =
    earlyWarning.alertLevel === "warning"
      ? "var(--accent-danger)"
      : earlyWarning.alertLevel === "watch"
        ? "var(--accent-mustard)"
        : "var(--accent-olive)";

  const alertHeadline =
    earlyWarning.outlierCount >= 2
      ? `${earlyWarning.outlierCount} vitals outside 60d range`
      : earlyWarning.autonomicState === "suppressed"
        ? "7d ln(RMSSD) below 60d SWC range"
        : earlyWarning.outlierCount === 1
          ? "1 vital outside 60d range"
          : "All vitals within 60d range";

  const toggleBreakdown = (key: "sleep" | "recovery" | "strain") => {
    setActiveBreakdown((prev) => (prev === key ? null : key));
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[32px] font-light tracking-[-0.025em] text-[var(--ink-primary)]">
            Overview
          </h1>
          <HealthStatusBadge initialStatus={initialUserStatus} />
          {storageMode === "local_demo" && (
            <span className="rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">
              Demo data
            </span>
          )}
        </div>

        <DayCalendarPicker
          selectedDate={selectedDate}
          latestDate={latestDate}
          earliestDate={earliestDate}
          onSelectDate={setSelectedDate}
          dayDots={dayDots}
        />
      </header>

      {/* Early-Warning Outlier Strip */}
      <section
        aria-label="Early warning status"
        className="glass-card rounded-[7px] px-6 py-4"
        style={{
          backgroundImage: `radial-gradient(280px 120px at 4% 50%, color-mix(in oklab, ${alertColor} 15%, transparent), transparent 72%), var(--glass-card-bg)`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: alertColor }}
              aria-hidden="true"
            />
            <span className="text-[15px] font-medium text-[var(--ink-primary)]">
              {alertHeadline}
            </span>
            {earlyWarning.nightSignalStatus === "alert" && (
              <span className="rounded-[4px] bg-[var(--accent-danger-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-danger)]">
                {earlyWarning.consecutiveElevatedRhrNights} nights elevated RHR
              </span>
            )}
            {earlyWarning.nightSignalStatus === "watch" && (
              <span className="rounded-[4px] border border-[var(--border-line)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--accent-mustard)]">
                1 night elevated RHR
              </span>
            )}
            {earlyWarning.lnRmssd7d !== null &&
              earlyWarning.lnRmssdSwcLow !== null &&
              earlyWarning.lnRmssdSwcHigh !== null && (
                <span className="text-[12px] tabular-nums text-[var(--ink-secondary)]">
                  ln(RMSSD) 7d: {earlyWarning.lnRmssd7d} (SWC{" "}
                  {earlyWarning.lnRmssdSwcLow}–{earlyWarning.lnRmssdSwcHigh})
                  {multivariateAnomaly.mahalanobisDistance !== null
                    ? ` · Dₘ ${multivariateAnomaly.mahalanobisDistance.toFixed(1)}`
                    : ""}
                </span>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {earlyWarning.outliers.map((o) => (
              <span
                key={o.key}
                className={`rounded-full px-3 py-1 text-[12px] tabular-nums ${
                  o.isOutlier
                    ? "bg-[var(--accent-danger-soft)] font-medium text-[var(--accent-danger)]"
                    : "bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                }`}
              >
                {o.label}{" "}
                <strong className="font-medium text-[var(--ink-primary)]">
                  {o.latest ?? "—"}
                </strong>
                {o.zScore !== null && (
                  <span className="ml-1 text-[11px] opacity-75">
                    ({o.zScore > 0 ? `+${o.zScore}` : o.zScore}σ)
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Clickable Sleep, Recovery & Strain Cards + Expandable Metric Breakdown */}
      <section aria-label="Sleep, recovery, and strain" className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          {(() => {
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

            const dateBadge = selectedDayScores.date.slice(5);

            return (
              <>
                <button
                  type="button"
                  onClick={() => toggleBreakdown("sleep")}
                  aria-expanded={activeBreakdown === "sleep"}
                  className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:rounded-[7px] sm:p-6 ${
                    activeBreakdown === "sleep" ? "ring-1 ring-[var(--border-strong)]" : ""
                  }`}
                  style={{
                    backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${sleepColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
                      Sleep
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {dateBadge}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3.5">
                    <span
                      className="text-[30px] font-light leading-none tracking-[-0.025em] sm:text-[36px]"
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
                  className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:rounded-[7px] sm:p-6 ${
                    activeBreakdown === "recovery" ? "ring-1 ring-[var(--border-strong)]" : ""
                  }`}
                  style={{
                    backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${recColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
                      Recovery
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {dateBadge}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3.5">
                    <span
                      className="text-[30px] font-light leading-none tracking-[-0.025em] sm:text-[36px]"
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
                  className={`glass-card glass-card-interactive btn-tactile overflow-hidden rounded-[7px] p-4 text-left sm:rounded-[7px] sm:p-6 ${
                    activeBreakdown === "strain" ? "ring-1 ring-[var(--border-strong)]" : ""
                  }`}
                  style={{
                    backgroundImage: `radial-gradient(160px 100px at 94% 12%, color-mix(in oklab, ${strainColor} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
                      Strain
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                      Target {banisterTarget.recommendedStrainMin}–{banisterTarget.recommendedStrainMax} · {dateBadge}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-1 tabular-nums sm:mt-3.5">
                    <span
                      className="text-[30px] font-light leading-none tracking-[-0.025em] sm:text-[36px]"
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
                    {/* Optimal Banister target zone highlight on the bar */}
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
              </>
            );
          })()}
        </div>

        {/* Expanded driver breakdown for the clicked score card */}
        {activeBreakdown === "sleep" && (
          <div className="glass-card rounded-[7px] p-5 sm:rounded-[7px]">
            <div className="mb-3 flex items-center justify-between text-[12px] text-[var(--ink-secondary)]">
              <span className="font-medium uppercase tracking-[0.06em]">
                Sleep components · {selectedDate.slice(5)}
              </span>
              <span className="text-[11px] text-[var(--ink-muted)]">
                Poor · Sufficient · Optimal
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {breakdowns.sleep.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-3 text-[13px]"
                >
                  <span className="text-[var(--ink-secondary)]">{row.label}</span>
                  <div className="flex items-center gap-4">
                    <TierPill tier={row.tier} />
                    <span className="w-12 text-right font-medium tabular-nums text-[var(--ink-primary)]">
                      {row.value}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeBreakdown === "recovery" && (
          <div className="glass-card rounded-[7px] p-5 sm:rounded-[7px]">
            <div className="mb-3 flex items-center justify-between text-[12px] text-[var(--ink-secondary)]">
              <span className="font-medium uppercase tracking-[0.06em]">
                Recovery components · {selectedDate.slice(5)} vs 30d avg
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {breakdowns.recovery.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-3 text-[13px]"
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
          </div>
        )}

        {activeBreakdown === "strain" && (
          <div className="glass-card rounded-[7px] p-5 sm:rounded-[7px]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
              <span className="font-medium uppercase tracking-[0.06em]">
                Strain components · {selectedDate.slice(5)} vs 30d avg
              </span>
              <span className="rounded-full bg-[color-mix(in_oklab,#5fa8ff_15%,transparent)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#5fa8ff]">
                Adaptive target {banisterTarget.recommendedStrainMin}–{banisterTarget.recommendedStrainMax}
              </span>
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
          </div>
        )}
      </section>

      {/* 30-day rolling vital summary cards */}
      <section
        aria-label="30-day rolling baseline summary"
        className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
      >
        <StatCard stats={hrvStats} accent="var(--accent-olive)" />
        <StatCard stats={rhrStats} accent="var(--ink-primary)" />
        <StatCard stats={respStats} accent="var(--accent-mustard)" />
        <StatCard stats={spo2Stats} accent="var(--accent-indigo)" />
      </section>

      {/* Daily Tracked Overview: Sleep + Activities with Strain */}
      <section aria-label="Daily tracked sleep and activities" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Sleep tracked */}
        <div className="glass-card rounded-[7px] p-5 sm:rounded-[7px] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BedDouble className="h-4 w-4 text-[#3dd6c8]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="text-[15px] font-medium text-[var(--ink-primary)]">
                Sleep tracked
              </h2>
            </div>
            <Link
              href="/sleep"
              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <span>Sleep</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.7} />
            </Link>
          </div>

          {selectedVital?.sleepDurationMin ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-[28px] font-light leading-none tracking-[-0.02em] text-[var(--ink-primary)]">
                    {formatHoursMinWords(selectedVital.sleepDurationMin)}
                  </span>
                  {selectedVital.sleepEfficiencyPct !== null && (
                    <span className="text-[12px] text-[var(--ink-secondary)]">
                      {selectedVital.sleepEfficiencyPct}% eff
                    </span>
                  )}
                </div>

                {selectedVital.bedtimeMinFromMidnight !== null &&
                  selectedVital.wakeMinFromMidnight !== null && (
                    <span className="text-[12px] text-[var(--ink-muted)]">
                      {formatClockMinutes(selectedVital.bedtimeMinFromMidnight)} →{" "}
                      {formatClockMinutes(selectedVital.wakeMinFromMidnight)}
                    </span>
                  )}
              </div>

              {/* Stage proportion bar */}
              {(() => {
                const deep = selectedVital.sleepDeepMin ?? 0;
                const rem = selectedVital.sleepRemMin ?? 0;
                const light = selectedVital.sleepLightMin ?? 0;
                const awake = selectedVital.sleepAwakeMin ?? 0;
                const total = Math.max(1, deep + rem + light + awake);
                const stages = [
                  { label: "Deep", min: deep, color: "#9c7cf4" },
                  { label: "REM", min: rem, color: "#6fd4f7" },
                  { label: "Light", min: light, color: "#5fa8ff" },
                  { label: "Awake", min: awake, color: "#f085a8" },
                ];

                return (
                  <>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                      {stages.map((st) =>
                        st.min > 0 ? (
                          <div
                            key={st.label}
                            style={{
                              width: `${(st.min / total) * 100}%`,
                              backgroundColor: st.color,
                            }}
                            title={`${st.label}: ${formatHoursMinWords(st.min)}`}
                          />
                        ) : null,
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {stages.map((st) => (
                        <div
                          key={st.label}
                          className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 py-2"
                        >
                          <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: st.color }}
                            />
                            <span>{st.label}</span>
                          </div>
                          <div className="mt-1 text-[13px] font-medium tabular-nums text-[var(--ink-primary)]">
                            {formatHoursMinWords(st.min)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          ) : null}
        </div>

        {/* Activities tracked */}
        <div className="glass-card rounded-[7px] p-5 sm:rounded-[7px] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 text-[#5fa8ff]" strokeWidth={1.7} aria-hidden="true" />
              <h2 className="text-[15px] font-medium text-[var(--ink-primary)]">
                Activities tracked
              </h2>
            </div>
            <Link
              href="/fitness"
              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <span>Fitness</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.7} />
            </Link>
          </div>

          {dayActivities.length > 0 && (
            <div className="mt-4 space-y-2.5">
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
                    className="row-hover flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-4 py-3 transition-colors"
                  >
                    <Link
                      href={isNap ? "/sleep" : "/fitness"}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)]">
                        {isNap ? (
                          <Moon className="h-4 w-4 text-[#a8a9fc]" strokeWidth={1.7} />
                        ) : isStrength ? (
                          <Dumbbell className="h-4 w-4" strokeWidth={1.7} />
                        ) : (
                          <Activity className="h-4 w-4" strokeWidth={1.7} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-medium text-[var(--ink-primary)]">
                          {w.title}
                        </div>
                        <div className="mt-0.5 truncate text-[12px] tabular-nums text-[var(--ink-muted)]">
                          {timeRange} · {metaParts.join(" · ")}
                        </div>
                      </div>
                    </Link>

                    <div className="flex shrink-0 items-center gap-2">
                      {!isNap && (
                        <select
                          aria-label={`Reclassify ${w.title}`}
                          value={w.activityType ?? actProfile.id}
                          disabled={reclassifyingId === w.id}
                          onChange={(e) => handleReclassify(w.id, e.target.value)}
                          title="Reclassify activity (locks against future syncs)"
                          className="h-7 max-w-[136px] cursor-pointer rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--ink-secondary)] outline-none transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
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
                      )}

                      {isNap ? (
                        <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#a8a9fc_16%,transparent)] px-3 py-1 text-right">
                          <span className="text-[12px] font-medium text-[#a8a9fc]">Rest</span>
                        </div>
                      ) : isRecovery ? (
                        <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#22a176_16%,transparent)] px-3 py-1 text-right">
                          <span className="text-[12px] font-medium text-[#22a176]">Recovery</span>
                        </div>
                      ) : (
                        <div className="shrink-0 rounded-full bg-[color-mix(in_oklab,#5fa8ff_16%,transparent)] px-3 py-1 text-right tabular-nums">
                          <span className="text-[11px] text-[#5fa8ff]">Strain </span>
                          <span className="text-[13px] font-semibold text-[#5fa8ff]">
                            {strain.toFixed(1)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Weekly Health Age (always expanded + link to full Ageing tab) */}
      <HealthAgeCard
        summary={healthAge}
        profile={profile}
        onProfileChange={setProfile}
      />
    </div>
  );
}
