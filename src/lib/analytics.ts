import type {
  DailyVital,
  FoodLog,
  MetricTrendStats,
  TimeRangeKey,
  Workout,
} from "@/types/health";
import { resolveActivityProfile } from "@/lib/activity-catalog";

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

export function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values)!;
  const variance =
    values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (idx - lower);
}

export function filterByRange<T extends { date: string }>(
  items: T[],
  range: TimeRangeKey,
): T[] {
  if (range === "all" || items.length === 0) return items;
  const daysMap: Record<Exclude<TimeRangeKey, "all">, number> = {
    "30d": 30,
    "90d": 90,
    "180d": 180,
    "365d": 365,
  };
  const days = daysMap[range];
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const latestDate = new Date(`${sorted[sorted.length - 1].date}T00:00:00Z`);
  const cutoff = new Date(latestDate);
  cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1));
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return sorted.filter((item) => item.date >= cutoffStr);
}

export interface RollingPoint {
  date: string;
  value: number | null;
  rolling7d: number | null;
  rolling30d: number | null;
  p10: number | null;
  p90: number | null;
}

export function buildRollingSeries(
  vitals: DailyVital[],
  extractor: (v: DailyVital) => number | null,
): RollingPoint[] {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const raw = sorted.map((v) => extractor(v));

  return sorted.map((v, idx) => {
    const win7 = raw.slice(Math.max(0, idx - 6), idx + 1).filter((n): n is number => n !== null);
    const win30 = raw.slice(Math.max(0, idx - 29), idx + 1).filter((n): n is number => n !== null);
    const win60 = raw.slice(Math.max(0, idx - 59), idx + 1).filter((n): n is number => n !== null);

    const avg7 = mean(win7);
    const avg30 = mean(win30);
    const p10 = percentile(win60, 10);
    const p90 = percentile(win60, 90);

    return {
      date: v.date,
      value: raw[idx],
      rolling7d: avg7 !== null ? round1(avg7) : null,
      rolling30d: avg30 !== null ? round1(avg30) : null,
      p10: p10 !== null ? round1(p10) : null,
      p90: p90 !== null ? round1(p90) : null,
    };
  });
}

export function computeMetricStats(
  vitals: DailyVital[],
  metric: string,
  unit: string,
  extractor: (v: DailyVital) => number | null,
): MetricTrendStats {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const allVals = sorted.map(extractor).filter((n): n is number => n !== null);
  const last7 = sorted.slice(-7).map(extractor).filter((n): n is number => n !== null);
  const last30 = sorted.slice(-30).map(extractor).filter((n): n is number => n !== null);
  const prior30 = sorted.slice(-60, -30).map(extractor).filter((n): n is number => n !== null);
  const last90 = sorted.slice(-90).map(extractor).filter((n): n is number => n !== null);

  const avg7d = mean(last7);
  const avg30d = mean(last30);
  const avgPrior30d = mean(prior30);
  const avg90d = mean(last90);
  const p10 = percentile(last90.length >= 14 ? last90 : allVals, 10);
  const median = percentile(last90.length >= 14 ? last90 : allVals, 50);
  const p90 = percentile(last90.length >= 14 ? last90 : allVals, 90);

  const delta =
    avg30d !== null && avgPrior30d !== null ? round1(avg30d - avgPrior30d) : null;
  const deltaPct =
    delta !== null && avgPrior30d && avgPrior30d !== 0
      ? round1((delta / Math.abs(avgPrior30d)) * 100)
      : null;

  return {
    metric,
    unit,
    latest: allVals.length > 0 ? round1(allVals[allVals.length - 1]) : null,
    avg7d: avg7d !== null ? round1(avg7d) : null,
    avg30d: avg30d !== null ? round1(avg30d) : null,
    avg90d: avg90d !== null ? round1(avg90d) : null,
    baselineP10: p10 !== null ? round1(p10) : null,
    baselineMedian: median !== null ? round1(median) : null,
    baselineP90: p90 !== null ? round1(p90) : null,
    delta30dVsPrior30d: delta,
    deltaPct,
  };
}

/**
 * Evidence-based Early Warning & Autonomic Readiness:
 * 1. Plews & Altini (HRV4Training): ln(RMSSD) 7-day rolling mean vs 60-day Smallest Worthwhile Change (mean ± 0.5 SD)
 * 2. UCSF TemPredict multi-metric outlier detection across 5 overnight vitals (HRV, RHR, Temp, RR, SpO2)
 */
export interface VitalOutlierCheck {
  key: string;
  label: string;
  unit: string;
  latest: number | null;
  baselineMean: number | null;
  zScore: number | null;
  isOutlier: boolean;
  direction: "high" | "low" | "normal";
}

export interface EarlyWarningReport {
  date: string | null;
  lnRmssd7d: number | null;
  lnRmssd60dMean: number | null;
  lnRmssdSwcLow: number | null;
  lnRmssdSwcHigh: number | null;
  autonomicState: "within_normal" | "suppressed" | "elevated" | "insufficient_data";
  outlierCount: number;
  outliers: VitalOutlierCheck[];
  /** Stanford NightSignal (Mishra et al., 2020): consecutive nights with RHR >= baseline + 3 bpm */
  consecutiveElevatedRhrNights: number;
  nightSignalStatus: "clear" | "watch" | "alert";
  alertLevel: "normal" | "watch" | "warning";
}

export function computeEarlyWarningStatus(vitals: DailyVital[]): EarlyWarningReport {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 14) {
    return {
      date: sorted[sorted.length - 1]?.date ?? null,
      lnRmssd7d: null,
      lnRmssd60dMean: null,
      lnRmssdSwcLow: null,
      lnRmssdSwcHigh: null,
      autonomicState: "insufficient_data",
      outlierCount: 0,
      outliers: [],
      consecutiveElevatedRhrNights: 0,
      nightSignalStatus: "clear",
      alertLevel: "normal",
    };
  }

  const latest = sorted[sorted.length - 1];
  // Baseline window: 60 days preceding the most recent 7 days (or all prior days up to 60)
  const baselineSlice = sorted.slice(Math.max(0, sorted.length - 61), sorted.length - 1);
  const last7Slice = sorted.slice(-7);

  // 1. Plews & Altini ln(RMSSD) SWC
  const ln60 = baselineSlice
    .map((v) => (v.hrvRmssdMs && v.hrvRmssdMs > 0 ? Math.log(v.hrvRmssdMs) : null))
    .filter((n): n is number => n !== null);
  const ln7 = last7Slice
    .map((v) => (v.hrvRmssdMs && v.hrvRmssdMs > 0 ? Math.log(v.hrvRmssdMs) : null))
    .filter((n): n is number => n !== null);

  const ln60Mean = mean(ln60);
  const ln60Sd = stdDev(ln60);
  const ln7Mean = mean(ln7);

  let autonomicState: EarlyWarningReport["autonomicState"] = "insufficient_data";
  let lnRmssdSwcLow: number | null = null;
  let lnRmssdSwcHigh: number | null = null;

  if (ln60Mean !== null && ln60Sd !== null && ln7Mean !== null) {
    const swc = 0.5 * ln60Sd;
    lnRmssdSwcLow = round2(ln60Mean - swc);
    lnRmssdSwcHigh = round2(ln60Mean + swc);
    if (ln7Mean < ln60Mean - swc) {
      autonomicState = "suppressed";
    } else if (ln7Mean > ln60Mean + swc) {
      autonomicState = "elevated";
    } else {
      autonomicState = "within_normal";
    }
  }

  // 2. Multi-metric overnight outlier checks (adverse direction z-score > 1.5 SD)
  const checksConfig: Array<{
    key: string;
    label: string;
    unit: string;
    extract: (v: DailyVital) => number | null;
    adverse: "low" | "high";
  }> = [
    { key: "hrv", label: "HRV", unit: "ms", extract: (v) => v.hrvRmssdMs, adverse: "low" },
    { key: "rhr", label: "Resting HR", unit: "bpm", extract: (v) => v.restingHrBpm, adverse: "high" },
    { key: "temp", label: "Skin temp", unit: "°C", extract: (v) => v.skinTempDeltaC, adverse: "high" },
    { key: "rr", label: "Resp. rate", unit: "rpm", extract: (v) => v.respiratoryRateRpm, adverse: "high" },
    { key: "spo2", label: "SpO2", unit: "%", extract: (v) => v.spo2Pct, adverse: "low" },
  ];

  const outliers: VitalOutlierCheck[] = checksConfig.map((cfg) => {
    const baseVals = baselineSlice
      .map(cfg.extract)
      .filter((n): n is number => n !== null);
    const val = cfg.extract(latest);
    const m = mean(baseVals);
    const sd = stdDev(baseVals);
    if (val === null || m === null || sd === null || sd === 0) {
      return {
        key: cfg.key,
        label: cfg.label,
        unit: cfg.unit,
        latest: val,
        baselineMean: m !== null ? round1(m) : null,
        zScore: null,
        isOutlier: false,
        direction: "normal",
      };
    }
    const z = round2((val - m) / sd);
    const isOutlier = cfg.adverse === "low" ? z <= -1.5 : z >= 1.5;
    const direction: VitalOutlierCheck["direction"] =
      z >= 1.5 ? "high" : z <= -1.5 ? "low" : "normal";

    return {
      key: cfg.key,
      label: cfg.label,
      unit: cfg.unit,
      latest: round1(val),
      baselineMean: round1(m),
      zScore: z,
      isOutlier,
      direction,
    };
  });

  // 3. Stanford NightSignal (Mishra et al., 2020): consecutive nights with RHR >= baseline median + 3 bpm
  const baseRhrs = baselineSlice
    .map((v) => v.restingHrBpm)
    .filter((n): n is number => n !== null);
  const baseRhrMedian = percentile(baseRhrs, 0.5);
  let consecutiveElevatedRhrNights = 0;
  if (baseRhrMedian !== null) {
    for (let idx = sorted.length - 1; idx >= Math.max(0, sorted.length - 7); idx--) {
      const r = sorted[idx].restingHrBpm;
      if (r !== null && r >= baseRhrMedian + 3.0) {
        consecutiveElevatedRhrNights += 1;
      } else {
        break;
      }
    }
  }
  const nightSignalStatus: EarlyWarningReport["nightSignalStatus"] =
    consecutiveElevatedRhrNights >= 2
      ? "alert"
      : consecutiveElevatedRhrNights === 1
        ? "watch"
        : "clear";

  const outlierCount = outliers.filter((o) => o.isOutlier).length;
  const alertLevel: EarlyWarningReport["alertLevel"] =
    outlierCount >= 2 || nightSignalStatus === "alert"
      ? "warning"
      : outlierCount === 1 || autonomicState === "suppressed" || nightSignalStatus === "watch"
        ? "watch"
        : "normal";

  return {
    date: latest.date,
    lnRmssd7d: ln7Mean !== null ? round2(ln7Mean) : null,
    lnRmssd60dMean: ln60Mean !== null ? round2(ln60Mean) : null,
    lnRmssdSwcLow,
    lnRmssdSwcHigh,
    autonomicState,
    outlierCount,
    outliers,
    consecutiveElevatedRhrNights,
    nightSignalStatus,
    alertLevel,
  };
}

/** Format minutes-from-midnight (e.g. -45 -> "23:15", 420 -> "07:00") */
export function formatClockMinutes(minFromMidnight: number): string {
  const normalized = ((Math.round(minFromMidnight) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export interface SleepTimingPoint {
  date: string;
  bedtimeMin: number | null;
  wakeMin: number | null;
  midpointMin: number | null;
  sleepHours: number | null;
  efficiencyPct: number | null;
  rolling14dDebtHours: number | null;
}

export interface SleepAnalyticsSummary {
  avgDurationHours30d: number | null;
  avgEfficiency30d: number | null;
  deepPct30d: number | null;
  remPct30d: number | null;
  lightPct30d: number | null;
  avgBedtime: string | null;
  avgWakeTime: string | null;
  bedtimeStdDevMin30d: number | null;
  /** Windred et al. (2024, SLEEP): Sleep Regularity Index (0–100) from consecutive sleep/wake overlap */
  sleepRegularityIndex: number | null;
  /** Roenneberg: Social Jetlag (minutes difference between weekend and weekday sleep midpoints) */
  socialJetlagMin: number | null;
  current14dDebtHours: number | null;
  series: SleepTimingPoint[];
}

export function computeSleepAnalytics(
  vitals: DailyVital[],
  targetHours = 7.5,
): SleepAnalyticsSummary {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const last30 = sorted.slice(-30);

  const dur30 = last30
    .map((v) => (v.sleepDurationMin !== null ? v.sleepDurationMin / 60 : null))
    .filter((n): n is number => n !== null);
  const eff30 = last30
    .map((v) => v.sleepEfficiencyPct)
    .filter((n): n is number => n !== null);
  const bed30 = last30
    .map((v) => v.bedtimeMinFromMidnight)
    .filter((n): n is number => n !== null);
  const wake30 = last30
    .map((v) => v.wakeMinFromMidnight)
    .filter((n): n is number => n !== null);

  let deepTotal = 0;
  let remTotal = 0;
  let lightTotal = 0;
  for (const v of last30) {
    deepTotal += v.sleepDeepMin ?? 0;
    remTotal += v.sleepRemMin ?? 0;
    lightTotal += v.sleepLightMin ?? 0;
  }
  const stageTotal = deepTotal + remTotal + lightTotal;

  const series: SleepTimingPoint[] = sorted.map((v, idx) => {
    const sleepHours =
      v.sleepDurationMin !== null ? round2(v.sleepDurationMin / 60) : null;
    const midpointMin =
      v.bedtimeMinFromMidnight !== null && v.wakeMinFromMidnight !== null
        ? Math.round((v.bedtimeMinFromMidnight + v.wakeMinFromMidnight) / 2)
        : null;

    const win14 = sorted
      .slice(Math.max(0, idx - 13), idx + 1)
      .map((x) => (x.sleepDurationMin !== null ? targetHours - x.sleepDurationMin / 60 : null))
      .filter((n): n is number => n !== null);
    const debt =
      win14.length > 0
        ? round1(win14.reduce((acc, d) => acc + d, 0))
        : null;

    return {
      date: v.date,
      bedtimeMin: v.bedtimeMinFromMidnight,
      wakeMin: v.wakeMinFromMidnight,
      midpointMin,
      sleepHours,
      efficiencyPct: v.sleepEfficiencyPct,
      rolling14dDebtHours: debt,
    };
  });

  const avgBed = mean(bed30);
  const avgWake = mean(wake30);
  const bedSd = stdDev(bed30);
  const avgDur = mean(dur30);
  const avgEff = mean(eff30);

  // Windred et al. (2024, SLEEP) Sleep Regularity Index (0–100) across consecutive nights
  const nightWindows = last30
    .filter((v) => v.bedtimeMinFromMidnight !== null && v.wakeMinFromMidnight !== null)
    .map((v) => ({
      date: v.date,
      start: v.bedtimeMinFromMidnight!,
      end: v.wakeMinFromMidnight!,
    }));

  let sleepRegularityIndex: number | null = null;
  if (nightWindows.length >= 3) {
    let totalAgreement = 0;
    let pairs = 0;
    for (let i = 1; i < nightWindows.length; i++) {
      const a = nightWindows[i - 1];
      const b = nightWindows[i];
      // Evaluate 1440-minute day agreement (both asleep or both awake)
      const aStart = a.start;
      const aEnd = a.end > a.start ? a.end : a.end + 1440;
      const bStart = b.start;
      const bEnd = b.end > b.start ? b.end : b.end + 1440;
      const overlapStart = Math.max(aStart, bStart);
      const overlapEnd = Math.min(aEnd, bEnd);
      const bothAsleep = Math.max(0, overlapEnd - overlapStart);
      const unionAsleep = (aEnd - aStart) + (bEnd - bStart) - bothAsleep;
      const mismatch = unionAsleep - bothAsleep;
      const agree = Math.max(0, 1440 - mismatch) / 1440;
      totalAgreement += agree;
      pairs += 1;
    }
    if (pairs > 0) {
      // Phillips / Windred formula: SRI = 200 * (mean_agreement - 0.5)
      sleepRegularityIndex = Math.round(
        Math.max(0, Math.min(100, 200 * (totalAgreement / pairs - 0.5))),
      );
    }
  }

  // Roenneberg Social Jetlag: |weekend midpoint - weekday midpoint| in minutes
  const weekdayMids: number[] = [];
  const weekendMids: number[] = [];
  for (const nw of nightWindows) {
    const dow = new Date(`${nw.date}T00:00:00Z`).getUTCDay(); // 0=Sun, 6=Sat
    const mid = (nw.start + nw.end) / 2;
    if (dow === 0 || dow === 6) weekendMids.push(mid);
    else weekdayMids.push(mid);
  }
  const avgWd = mean(weekdayMids);
  const avgWe = mean(weekendMids);
  const socialJetlagMin =
    avgWd !== null && avgWe !== null ? Math.round(Math.abs(avgWe - avgWd)) : null;

  return {
    avgDurationHours30d: avgDur !== null ? round1(avgDur) : null,
    avgEfficiency30d: avgEff !== null ? round1(avgEff) : null,
    deepPct30d: stageTotal > 0 ? Math.round((deepTotal / stageTotal) * 100) : null,
    remPct30d: stageTotal > 0 ? Math.round((remTotal / stageTotal) * 100) : null,
    lightPct30d: stageTotal > 0 ? Math.round((lightTotal / stageTotal) * 100) : null,
    avgBedtime: avgBed !== null ? formatClockMinutes(avgBed) : null,
    avgWakeTime: avgWake !== null ? formatClockMinutes(avgWake) : null,
    bedtimeStdDevMin30d: bedSd !== null ? Math.round(bedSd) : null,
    sleepRegularityIndex,
    socialJetlagMin,
    current14dDebtHours:
      series.length > 0 ? series[series.length - 1].rolling14dDebtHours : null,
    series,
  };
}

/** Epley estimated 1RM formula */
export function estimate1RM(weightKg: number, reps: number): number {
  if (reps <= 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

export interface ExerciseProgressPoint {
  date: string;
  workoutTitle: string;
  bestE1RmKg: number;
  topWeightKg: number;
  volumeKg: number;
}

export function buildExerciseProgression(
  workouts: Workout[],
  exerciseName: string,
): ExerciseProgressPoint[] {
  const target = exerciseName.toLowerCase();
  const points: ExerciseProgressPoint[] = [];

  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    const match = w.exercises.find((ex) => ex.title.toLowerCase() === target);
    if (!match) continue;
    let bestE1RmKg = 0;
    let topWeightKg = 0;
    let volumeKg = 0;
    for (const set of match.sets) {
      if (set.type === "warmup" || !set.weightKg || !set.reps) continue;
      topWeightKg = Math.max(topWeightKg, set.weightKg);
      bestE1RmKg = Math.max(bestE1RmKg, estimate1RM(set.weightKg, set.reps));
      volumeKg += set.weightKg * set.reps;
    }
    if (bestE1RmKg > 0) {
      points.push({
        date: w.date,
        workoutTitle: w.title,
        bestE1RmKg: round1(bestE1RmKg),
        topWeightKg: round1(topWeightKg),
        volumeKg: Math.round(volumeKg),
      });
    }
  }
  return points;
}

export interface ExercisePersonalRecord {
  exercise: string;
  bestE1RmKg: number;
  bestWeightKg: number;
  bestReps: number;
  date: string;
  sessions: number;
}

export function computeHevyPersonalRecords(
  workouts: Workout[],
): ExercisePersonalRecord[] {
  const map = new Map<string, ExercisePersonalRecord>();
  for (const w of workouts) {
    for (const ex of w.exercises) {
      let bestE1Rm = 0;
      let bestW = 0;
      let bestR = 0;
      for (const s of ex.sets) {
        if (s.type === "warmup" || !s.weightKg || !s.reps) continue;
        const e1 = estimate1RM(s.weightKg, s.reps);
        if (e1 > bestE1Rm) {
          bestE1Rm = e1;
          bestW = s.weightKg;
          bestR = s.reps;
        }
      }
      if (bestE1Rm <= 0) continue;
      const existing = map.get(ex.title);
      if (!existing) {
        map.set(ex.title, {
          exercise: ex.title,
          bestE1RmKg: bestE1Rm,
          bestWeightKg: bestW,
          bestReps: bestR,
          date: w.date,
          sessions: 1,
        });
      } else {
        existing.sessions += 1;
        if (bestE1Rm > existing.bestE1RmKg) {
          existing.bestE1RmKg = bestE1Rm;
          existing.bestWeightKg = bestW;
          existing.bestReps = bestR;
          existing.date = w.date;
        }
      }
    }
  }
  return [...map.values()].sort((a, b) => b.sessions - a.sessions);
}

function getMondayKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDay();
  const diffToMon = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diffToMon);
  return d.toISOString().slice(0, 10);
}

export interface WeeklyWorkoutSummary {
  weekStart: string;
  sessions: number;
  strengthSessions: number;
  cardioSessions: number;
  totalVolumeKg: number;
  totalDurationMin: number;
  cardioDistanceKm: number;
  z1: number;
  z2: number;
  z3: number;
  z4: number;
  z5: number;
}

export function aggregateWeeklyWorkouts(workouts: Workout[]): WeeklyWorkoutSummary[] {
  const map = new Map<string, WeeklyWorkoutSummary>();
  for (const w of workouts) {
    const weekStart = getMondayKey(w.date);
    const existing = map.get(weekStart) ?? {
      weekStart,
      sessions: 0,
      strengthSessions: 0,
      cardioSessions: 0,
      totalVolumeKg: 0,
      totalDurationMin: 0,
      cardioDistanceKm: 0,
      z1: 0,
      z2: 0,
      z3: 0,
      z4: 0,
      z5: 0,
    };
    existing.sessions += 1;
    if (w.category === "strength" || w.source === "hevy" || (w.volumeKg ?? 0) > 0) {
      existing.strengthSessions += 1;
    } else {
      existing.cardioSessions += 1;
    }
    existing.totalVolumeKg += Math.round(w.volumeKg ?? 0);
    existing.totalDurationMin += w.durationMin;
    existing.cardioDistanceKm = round1(existing.cardioDistanceKm + (w.distanceKm ?? 0));
    if (w.hrZones) {
      existing.z1 += w.hrZones.z1;
      existing.z2 += w.hrZones.z2;
      existing.z3 += w.hrZones.z3;
      existing.z4 += w.hrZones.z4;
      existing.z5 += w.hrZones.z5;
    }
    map.set(weekStart, existing);
  }
  return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export interface LoadVsRecoveryPoint {
  weekStart: string;
  trainingMinutes: number;
  volumeTons: number;
  avgHrvMs: number | null;
  avgRhrBpm: number | null;
}

export function buildTrainingLoadVsRecovery(
  vitals: DailyVital[],
  workouts: Workout[],
): LoadVsRecoveryPoint[] {
  const weeklyWorkouts = aggregateWeeklyWorkouts(workouts);
  const vitalsByWeek = new Map<string, { hrvs: number[]; rhrs: number[] }>();

  for (const v of vitals) {
    const wk = getMondayKey(v.date);
    const bucket = vitalsByWeek.get(wk) ?? { hrvs: [], rhrs: [] };
    if (v.hrvRmssdMs !== null) bucket.hrvs.push(v.hrvRmssdMs);
    if (v.restingHrBpm !== null) bucket.rhrs.push(v.restingHrBpm);
    vitalsByWeek.set(wk, bucket);
  }

  return weeklyWorkouts.map((wk) => {
    const vb = vitalsByWeek.get(wk.weekStart);
    const hrv = vb ? mean(vb.hrvs) : null;
    const rhr = vb ? mean(vb.rhrs) : null;
    return {
      weekStart: wk.weekStart,
      trainingMinutes: wk.totalDurationMin,
      volumeTons: round1(wk.totalVolumeKg / 1000),
      avgHrvMs: hrv !== null ? round1(hrv) : null,
      avgRhrBpm: rhr !== null ? round1(rhr) : null,
    };
  });
}

export interface CardioSummaryStats {
  sessions30d: number;
  distanceKm30d: number;
  avgRunPaceMinPerKm: number | null;
  avgCardioHrBpm: number | null;
  zone2MinPerWeek: number;
  zone45MinPerWeek: number;
}

export function computeCardioStats(workouts: Workout[]): CardioSummaryStats {
  const recent = filterByRange(workouts, "30d");
  const cardio = recent.filter((w) => w.category === "cardio");
  const paces = cardio
    .map((w) => w.avgPaceMinPerKm)
    .filter((n): n is number => n !== null);
  const hrs = cardio
    .map((w) => w.avgHrBpm)
    .filter((n): n is number => n !== null);

  let z2 = 0;
  let z45 = 0;
  for (const w of recent) {
    if (w.hrZones) {
      z2 += w.hrZones.z2;
      z45 += w.hrZones.z4 + w.hrZones.z5;
    }
  }

  const avgPace = mean(paces);
  const avgHr = mean(hrs);

  return {
    sessions30d: cardio.length,
    distanceKm30d: round1(cardio.reduce((acc, w) => acc + (w.distanceKm ?? 0), 0)),
    avgRunPaceMinPerKm: avgPace !== null ? round2(avgPace) : null,
    avgCardioHrBpm: avgHr !== null ? Math.round(avgHr) : null,
    zone2MinPerWeek: Math.round(z2 / 4.28),
    zone45MinPerWeek: Math.round(z45 / 4.28),
  };
}

export interface LiftProgressionTarget {
  exercise: string;
  lastDate: string;
  headline: string;
  latestSetsSummary: string;
  nextTarget: string;
  reason: string;
  status: "stalled" | "progressing" | "baseline";
  stalledSessions: number;
}

function getWeightIncrement(exerciseTitle: string, currentWeightKg: number): number {
  const lower = exerciseTitle.toLowerCase();
  if (lower.includes("dumbbell")) return 2;
  if (
    currentWeightKg >= 75 &&
    (lower.includes("deadlift") ||
      lower.includes("squat") ||
      lower.includes("leg press") ||
      lower.includes("calf"))
  ) {
    return 5;
  }
  if (
    lower.includes("curl") ||
    lower.includes("face pull") ||
    lower.includes("skullcrusher") ||
    lower.includes("lateral") ||
    lower.includes("extension") ||
    lower.includes("fly")
  ) {
    return currentWeightKg < 25 ? 2 : 2.5;
  }
  return 2.5;
}

function summarizeWorkingSets(
  sets: Workout["exercises"][number]["sets"],
): { headline: string; summary: string; kind: "weighted" | "bodyweight" | "timed" | "carry" } {
  const weighted = sets.filter((s) => (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0);
  if (weighted.length > 0) {
    const topWeight = Math.max(...weighted.map((s) => s.weightKg!));
    const allSameWeight = weighted.every((s) => s.weightKg === topWeight);
    const allSameReps = weighted.every((s) => s.reps === weighted[0].reps);
    const summary = allSameWeight
      ? allSameReps
        ? `${weighted.length}×${weighted[0].reps} @ ${topWeight} kg`
        : `${topWeight} kg × ${weighted.map((s) => s.reps).join(", ")}`
      : weighted.map((s) => `${s.weightKg}×${s.reps}`).join(" · ");
    return { headline: `${topWeight} kg`, summary, kind: "weighted" };
  }

  const carry = sets.filter((s) => (s.weightKg ?? 0) > 0 && ((s.distanceMeters ?? 0) > 0 || (s.durationSec ?? 0) > 0));
  if (carry.length > 0) {
    const topWeight = Math.max(...carry.map((s) => s.weightKg!));
    const dist = carry[0].distanceMeters;
    const dur = carry[0].durationSec;
    const unit = dist ? `${Math.round(dist)} m` : `${Math.round(dur!)}s`;
    return {
      headline: `${topWeight} kg`,
      summary: `${carry.length}×${unit} @ ${topWeight} kg`,
      kind: "carry",
    };
  }

  const timed = sets.filter((s) => (s.durationSec ?? 0) > 0);
  if (timed.length > 0) {
    const bestSec = Math.max(...timed.map((s) => Math.round(s.durationSec!)));
    const summary =
      timed.length === 1
        ? `${bestSec}s`
        : timed.map((s) => `${Math.round(s.durationSec!)}s`).join(", ");
    return { headline: `${bestSec}s`, summary, kind: "timed" };
  }

  const bw = sets.filter((s) => (s.reps ?? 0) > 0);
  if (bw.length > 0) {
    const allSame = bw.every((s) => s.reps === bw[0].reps);
    const summary = allSame
      ? `${bw.length}×${bw[0].reps} reps`
      : `${bw.map((s) => s.reps).join(", ")} reps`;
    return { headline: `${Math.max(...bw.map((s) => s.reps!))} reps`, summary, kind: "bodyweight" };
  }

  return { headline: "—", summary: "—", kind: "bodyweight" };
}

export function computeLiftProgressionTargets(
  workouts: Workout[],
  limit = 12,
): LiftProgressionTarget[] {
  interface SessionEntry {
    date: string;
    sets: Workout["exercises"][number]["sets"];
    topWeight: number;
    totalReps: number;
    bestE1Rm: number;
    bestDur: number;
    bestDist: number;
  }

  const history = new Map<string, SessionEntry[]>();
  const chronological = [...workouts].sort((a, b) => a.date.localeCompare(b.date));

  for (const w of chronological) {
    for (const ex of w.exercises) {
      const working = ex.sets.filter((s) => s.type !== "warmup");
      const sets = working.length > 0 ? working : ex.sets;
      if (sets.length === 0) continue;

      const topWeight = Math.max(0, ...sets.map((s) => s.weightKg ?? 0));
      const totalReps = sets.reduce((acc, s) => acc + (s.reps ?? 0), 0);
      const bestE1Rm = Math.max(
        0,
        ...sets.map((s) =>
          (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0
            ? estimate1RM(s.weightKg!, s.reps!)
            : 0,
        ),
      );
      const bestDur = Math.max(0, ...sets.map((s) => s.durationSec ?? 0));
      const bestDist = Math.max(0, ...sets.map((s) => s.distanceMeters ?? 0));

      const arr = history.get(ex.title) ?? [];
      arr.push({
        date: w.date,
        sets,
        topWeight,
        totalReps,
        bestE1Rm,
        bestDur,
        bestDist,
      });
      history.set(ex.title, arr);
    }
  }

  const results: LiftProgressionTarget[] = [];

  for (const [exercise, sessions] of history.entries()) {
    const latest = sessions[sessions.length - 1];
    const prev = sessions.length > 1 ? sessions[sessions.length - 2] : null;
    const { headline, summary, kind } = summarizeWorkingSets(latest.sets);
    if (headline === "—") continue;

    // Count how many consecutive recent sessions stayed at or below the same top performance
    let stalledSessions = 1;
    if (sessions.length > 1) {
      for (let i = sessions.length - 2; i >= 0; i--) {
        const s = sessions[i];
        const samePerf =
          kind === "weighted"
            ? s.topWeight === latest.topWeight && s.totalReps >= latest.totalReps
            : kind === "timed"
              ? s.bestDur >= latest.bestDur
              : kind === "carry"
                ? s.topWeight === latest.topWeight && s.bestDist >= latest.bestDist
                : s.totalReps >= latest.totalReps;
        if (samePerf) stalledSessions += 1;
        else break;
      }
    }

    const improved =
      prev !== null &&
      (kind === "weighted"
        ? latest.topWeight > prev.topWeight ||
          (latest.topWeight === prev.topWeight && latest.totalReps > prev.totalReps)
        : kind === "timed"
          ? latest.bestDur > prev.bestDur
          : kind === "carry"
            ? latest.topWeight > prev.topWeight || latest.bestDist > prev.bestDist
            : latest.totalReps > prev.totalReps);

    const status: LiftProgressionTarget["status"] =
      sessions.length === 1
        ? "baseline"
        : improved
          ? "progressing"
          : stalledSessions >= 2
            ? "stalled"
            : "baseline";

    let nextTarget = "";
    let reason = "";

    if (kind === "weighted") {
      const weighted = latest.sets.filter((s) => (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0);
      const topW = latest.topWeight;
      const topSets = weighted.filter((s) => s.weightKg === topW);
      const maxReps = Math.max(...topSets.map((s) => s.reps!));
      const minReps = Math.min(...topSets.map((s) => s.reps!));
      const inc = getWeightIncrement(exercise, topW);
      const nextW = round1(topW + inc);

      if (stalledSessions >= 2) {
        const targetReps = Math.max(4, maxReps - 2);
        nextTarget = `${nextW} kg × ${targetReps}–${maxReps}`;
        reason = `Same load ${stalledSessions}× — push +${inc} kg`;
      } else if (minReps === maxReps && maxReps >= 8) {
        const targetReps = Math.max(6, maxReps - 2);
        nextTarget = `${nextW} kg × ${targetReps}–${maxReps}`;
        reason = `Hit ${topSets.length}×${maxReps} cleanly — add ${inc} kg`;
      } else if (minReps < maxReps) {
        const nextRepsList = topSets.map((s) => Math.min(maxReps, s.reps! + (s.reps! < maxReps ? 1 : 0)));
        nextTarget = `${topW} kg × ${nextRepsList.join(", ")}`;
        reason = `Match ${maxReps} reps across sets first`;
      } else {
        nextTarget = `${topW} kg × ${maxReps + 1}`;
        reason = `Build +1 rep before moving to ${nextW} kg`;
      }
    } else if (kind === "carry") {
      const inc = getWeightIncrement(exercise, latest.topWeight);
      const nextW = round1(latest.topWeight + inc);
      const dist = latest.bestDist;
      nextTarget = dist > 0 ? `${nextW} kg × ${Math.round(dist)} m` : `${nextW} kg`;
      reason = stalledSessions >= 2 ? `Same load ${stalledSessions}× — add ${inc} kg` : `Add ${inc} kg or +5 m next session`;
    } else if (kind === "timed") {
      const nextSec = Math.round(latest.bestDur) + 5;
      nextTarget = `${nextSec}s`;
      reason = `Add +5s to your hold`;
    } else {
      const bw = latest.sets.filter((s) => (s.reps ?? 0) > 0);
      const maxReps = Math.max(...bw.map((s) => s.reps!));
      const minReps = Math.min(...bw.map((s) => s.reps!));
      if (minReps === maxReps && maxReps >= 8) {
        nextTarget = `+2.5 kg or ${bw.length}×${maxReps + 1}`;
        reason = `Ready for added load or +1 rep/set`;
      } else {
        const bumped = bw.map((s, idx) => (idx === 0 || s.reps! < maxReps ? s.reps! + 1 : s.reps!));
        nextTarget = `${bumped.join(", ")} reps`;
        reason = `Add +1 rep on first set`;
      }
    }

    results.push({
      exercise,
      lastDate: latest.date,
      headline,
      latestSetsSummary: summary,
      nextTarget,
      reason,
      status,
      stalledSessions,
    });
  }

  // Sort by most recently trained first, then stalled exercises first within the same day
  return results
    .sort((a, b) => {
      const dateCmp = b.lastDate.localeCompare(a.lastDate);
      if (dateCmp !== 0) return dateCmp;
      if (a.status === "stalled" && b.status !== "stalled") return -1;
      if (b.status === "stalled" && a.status !== "stalled") return 1;
      return a.exercise.localeCompare(b.exercise);
    })
    .slice(0, limit);
}

export interface DailyHealthScorePoint {
  date: string;
  recoveryPct: number | null;
  sleepPct: number | null;
  strain: number | null;
  cardioTrimp: number;
  muscularInol: number;
}

export interface HealthScoresSummary {
  latestRecoveryPct: number | null;
  avg7dRecoveryPct: number | null;
  latestRecoveryDate: string | null;
  latestSleepPct: number | null;
  avg7dSleepPct: number | null;
  latestSleepDate: string | null;
  latestStrain: number | null;
  avg7dStrain: number | null;
  latestStrainDate: string | null;
  latestCardioTrimp: number;
  latestMuscularInol: number;
  series: DailyHealthScorePoint[];
}

/**
 * Compute Hristov's INOL (Intensity & Number of Lifts) for a single workout's exercises.
 * Uses each exercise's best e1RM across history as the 1RM reference.
 */
export function computeWorkoutMuscularInol(
  workout: Workout,
  bestE1RmByExercise: Map<string, number>,
): number {
  let inol = 0;
  for (const ex of workout.exercises) {
    const working = ex.sets.filter((s) => s.type !== "warmup");
    const sets = working.length > 0 ? working : ex.sets;
    const ref1Rm = bestE1RmByExercise.get(ex.title) ?? 0;

    for (const s of sets) {
      const intensityBoost = s.type === "failure" || s.type === "dropset" ? 1.2 : 1.0;
      if ((s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0 && ref1Rm > 0) {
        const pct1Rm = Math.min(96, Math.max(40, (s.weightKg! / ref1Rm) * 100));
        inol += (s.reps! / (100 - pct1Rm)) * intensityBoost;
      } else if ((s.reps ?? 0) > 0) {
        // Bodyweight working set (e.g. Chin Up, Chest Dip)
        inol += 0.35 * intensityBoost;
      } else if ((s.durationSec ?? 0) > 0 || (s.distanceMeters ?? 0) > 0) {
        // Timed hold or loaded carry (e.g. Dead Hang, Farmers Walk)
        inol += 0.3 * intensityBoost;
      }
    }
  }
  return round2(inol);
}

/** Standalone 0-21 strain contribution of one workout (0 for recovery modalities). */
export function computeSingleWorkoutStrain(w: Workout): number {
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

/**
 * Published, transparent daily scores:
 * - Recovery (0-100%): Plews/Altini 60d ln(RMSSD) + inverted RHR z-scores + sleep sufficiency + outlier penalty.
 * - Sleep (0-100%): NSF duration vs 8h need (50%) + efficiency (20%) + Deep+REM restorative % (15%) + consistency (15%).
 * - Strain (0-21): Edwards HR Zone TRIMP + Hevy Muscular INOL mapped logarithmically: 21 * (1 - exp(-load / 160)).
 */
export function computeDailyHealthScores(
  vitals: DailyVital[],
  workouts: Workout[],
  sleepTargetHours = 8,
): HealthScoresSummary {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));

  // Best e1RM per exercise across history for INOL calculation
  const bestE1Rm = new Map<string, number>();
  for (const w of workouts) {
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        if ((s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0) {
          const e = estimate1RM(s.weightKg!, s.reps!);
          if (e > (bestE1Rm.get(ex.title) ?? 0)) {
            bestE1Rm.set(ex.title, e);
          }
        }
      }
    }
  }

  // Group workout cardio TRIMP + muscular INOL by date (respecting activity catalog multipliers)
  const workoutsByDate = new Map<string, { trimp: number; inol: number; kcal: number }>();
  for (const w of workouts) {
    const profile = resolveActivityProfile(w);
    if (profile.strainMultiplier <= 0) continue;
    const cur = workoutsByDate.get(w.date) ?? { trimp: 0, inol: 0, kcal: 0 };
    if (w.hrZones) {
      const rawTrimp =
        w.hrZones.z1 * 1 +
        w.hrZones.z2 * 2 +
        w.hrZones.z3 * 3 +
        w.hrZones.z4 * 4 +
        w.hrZones.z5 * 5;
      cur.trimp += rawTrimp * profile.strainMultiplier;
    } else if (w.durationMin > 0 && w.category === "cardio") {
      cur.trimp += w.durationMin * 1.8 * profile.strainMultiplier;
    }
    if (w.exercises.length > 0) {
      cur.inol += computeWorkoutMuscularInol(w, bestE1Rm);
    }
    if (w.activeKcal && w.activeKcal > 0 && profile.countsTowardAcwr) {
      cur.kcal += w.activeKcal;
    }
    workoutsByDate.set(w.date, cur);
  }

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const series: DailyHealthScorePoint[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const v = sorted[i];
    const window60 = sorted.slice(Math.max(0, i - 60), i);
    const window30 = sorted.slice(Math.max(0, i - 30), i);

    // 1. Sleep Score (0-100%)
    let sleepPct: number | null = null;
    if (v.sleepDurationMin !== null && v.sleepDurationMin > 0) {
      const hours = v.sleepDurationMin / 60;
      // Non-linear duration curve: shortfall below target penalizes steeply (5h48m/8h ≈ 49%, 7h/8h ≈ 75%, 8h/8h = 100%)
      const durRatio = clamp(hours / sleepTargetHours, 0, 1);
      const durScore = Math.pow(durRatio, 2.2) * 100;

      const effScore =
        v.sleepEfficiencyPct !== null
          ? clamp(((v.sleepEfficiencyPct - 70) / 25) * 100, 0, 100)
          : 85;

      // Restorative stages: blend absolute Deep/REM minutes (so short nights don't inflate %) with restorative ratio
      let stageScore = 80;
      if (v.sleepDeepMin !== null && v.sleepRemMin !== null) {
        const deepScore = clamp((v.sleepDeepMin / 85) * 100, 0, 100);
        const remScore = clamp((v.sleepRemMin / 100) * 100, 0, 100);
        const restorativeRatio = (v.sleepDeepMin + v.sleepRemMin) / v.sleepDurationMin;
        const ratioScore = clamp((restorativeRatio / 0.4) * 100, 0, 100);
        stageScore = deepScore * 0.35 + remScore * 0.35 + ratioScore * 0.3;
      }

      // Filter out stray daytime nap bedtimes (06:00–19:00) so consistency compares real nighttime sleep
      const isNightBedtime = (m: number) => m <= 360 || m >= 1140;
      const toCircularNightMin = (m: number) => (m >= 720 ? m - 1440 : m);
      const bedHistory = window30
        .map((x) => x.bedtimeMinFromMidnight)
        .filter((n): n is number => n !== null && isNightBedtime(n))
        .map(toCircularNightMin);
      const avgBed = mean(bedHistory);
      const consistencyScore =
        v.bedtimeMinFromMidnight !== null && isNightBedtime(v.bedtimeMinFromMidnight) && avgBed !== null
          ? clamp(
              100 - (Math.abs(toCircularNightMin(v.bedtimeMinFromMidnight) - avgBed) / 90) * 100,
              0,
              100,
            )
          : 85;

      let rawSleep =
        durScore * 0.5 + effScore * 0.2 + stageScore * 0.15 + consistencyScore * 0.15;

      // Overnight HR restlessness penalty (proxy for reduced nocturnal HR dip)
      const rhrHist = window60
        .map((x) => x.restingHrBpm)
        .filter((n): n is number => n !== null);
      const rhrBaseMean = mean(rhrHist);
      const rhrBaseSd = stdDev(rhrHist);
      if (
        v.restingHrBpm !== null &&
        rhrBaseMean !== null &&
        rhrBaseSd !== null &&
        rhrBaseSd > 0.2
      ) {
        const elevatedZ = (v.restingHrBpm - rhrBaseMean) / rhrBaseSd;
        if (elevatedZ > 0.5) {
          rawSleep -= Math.min(12, (elevatedZ - 0.5) * 5);
        }
      }

      sleepPct = Math.round(clamp(rawSleep, 5, 100));
    }

    // 2. Recovery Score (0-100%)
    let recoveryPct: number | null = null;
    if (v.hrvRmssdMs !== null || v.restingHrBpm !== null) {
      const lnHrv60 = window60
        .map((x) => (x.hrvRmssdMs !== null && x.hrvRmssdMs > 0 ? Math.log(x.hrvRmssdMs) : null))
        .filter((n): n is number => n !== null);
      const rhr60 = window60
        .map((x) => x.restingHrBpm)
        .filter((n): n is number => n !== null);
      const resp60 = window60
        .map((x) => x.respiratoryRateRpm)
        .filter((n): n is number => n !== null);
      const temp60 = window60
        .map((x) => x.skinTempDeltaC)
        .filter((n): n is number => n !== null);

      const hrvMean = mean(lnHrv60);
      const hrvSd = stdDev(lnHrv60);
      const zHrv =
        v.hrvRmssdMs !== null && v.hrvRmssdMs > 0 && hrvMean !== null && hrvSd !== null && hrvSd > 0.01
          ? clamp((Math.log(v.hrvRmssdMs) - hrvMean) / hrvSd, -2.5, 2.5)
          : 0;

      const rhrMean = mean(rhr60);
      const rhrSd = stdDev(rhr60);
      const zRhr =
        v.restingHrBpm !== null && rhrMean !== null && rhrSd !== null && rhrSd > 0.2
          ? clamp(-(v.restingHrBpm - rhrMean) / rhrSd, -2.5, 2.5)
          : 0;

      // Composite z-score mapped so 0σ -> 67%, +1.5σ -> ~97%, -1.5σ -> ~37%
      const sleepFactor = sleepPct !== null ? (sleepPct - 75) / 25 : 0;
      const compositeZ = zHrv * 0.5 + zRhr * 0.35 + sleepFactor * 0.15;
      let score = 67 + compositeZ * 20;

      // Continuous acute physiological stress / illness penalties (clamped at 2.5σ so single-sensor spikes don't floor at 5%)
      let adverseOutliers = 0;

      // Elevated Resting HR (> +1.0σ above 60d baseline)
      if (zRhr < -1.0) {
        score -= (Math.abs(zRhr) - 1.0) * 8;
        if (zRhr <= -1.5) adverseOutliers += 1;
      }

      // Suppressed HRV (< -1.5σ below 60d baseline)
      if (zHrv <= -1.5) {
        adverseOutliers += 1;
      }

      // Elevated Respiratory Rate (> +1.0σ above 60d baseline)
      const respMean = mean(resp60);
      const respSd = stdDev(resp60);
      if (
        v.respiratoryRateRpm !== null &&
        respMean !== null &&
        respSd !== null &&
        respSd > 0.1
      ) {
        const zResp = clamp((v.respiratoryRateRpm - respMean) / respSd, -2.5, 2.5);
        if (zResp > 1.0) {
          score -= (zResp - 0.8) * 10;
          if (zResp >= 1.5) adverseOutliers += 1;
        }
      }

      // Elevated Skin Temp (> +1.0σ above 60d baseline)
      const tempMean = mean(temp60);
      const tempSd = stdDev(temp60);
      if (
        v.skinTempDeltaC !== null &&
        tempMean !== null &&
        tempSd !== null &&
        tempSd > 0.05
      ) {
        const zTemp = clamp((v.skinTempDeltaC - tempMean) / tempSd, -2.5, 2.5);
        if (zTemp > 1.0) {
          score -= (zTemp - 0.8) * 10;
          if (zTemp >= 1.5) adverseOutliers += 1;
        }
      }

      // Low SpO2 (< -1.2σ or < 94.5%)
      const spo260 = window60
        .map((x) => x.spo2Pct)
        .filter((n): n is number => n !== null);
      const spo2Mean = mean(spo260);
      const spo2Sd = stdDev(spo260);
      if (
        v.spo2Pct !== null &&
        spo2Mean !== null &&
        spo2Sd !== null &&
        spo2Sd > 0.1
      ) {
        const zSpo2 = clamp((v.spo2Pct - spo2Mean) / spo2Sd, -2.5, 2.5);
        if (zSpo2 < -1.2 || v.spo2Pct < 94.5) {
          score -= Math.max(0.5, Math.abs(zSpo2) - 1.0) * 10;
          if (zSpo2 <= -1.5 || v.spo2Pct < 94.5) adverseOutliers += 1;
        }
      }

      // Multi-vital compounding penalty when 2+ vitals are simultaneously outside normal range
      if (adverseOutliers >= 2) {
        score -= (adverseOutliers - 1) * 9;
      }

      recoveryPct = Math.round(clamp(score, 5, 99));
    }

    // 3. Strain Score (0-21 logarithmic Edwards TRIMP + Hevy INOL + daily steps & active kcal)
    const wLoad = workoutsByDate.get(v.date) ?? { trimp: 0, inol: 0, kcal: 0 };
    const azmTrimp = (v.activeZoneMin ?? 0) * 1.6;
    const cardioTrimp = Math.round(Math.max(wLoad.trimp, azmTrimp));
    const muscularInol = round2(wLoad.inol);

    // Ambient daily movement load (workouts remain the dominant driver)
    const stepsLoad = v.steps !== null && v.steps > 0 ? (v.steps / 1000) * 1.8 : 0;
    const nonWorkoutKcal =
      v.activeKcal !== null && v.activeKcal > 0
        ? Math.max(0, v.activeKcal - wLoad.kcal)
        : 0;
    const kcalLoad = nonWorkoutKcal * 0.03;
    const ambientLoad =
      Math.max(stepsLoad, kcalLoad) + 0.35 * Math.min(stepsLoad, kcalLoad);

    const totalLoad = cardioTrimp + muscularInol * 10 + ambientLoad;
    const strain =
      totalLoad > 0 ? round1(clamp(21 * (1 - Math.exp(-totalLoad / 160)), 0.1, 21)) : null;

    series.push({
      date: v.date,
      recoveryPct,
      sleepPct,
      strain,
      cardioTrimp,
      muscularInol,
    });
  }

  const withRec = series.filter((p) => p.recoveryPct !== null);
  const withSleep = series.filter((p) => p.sleepPct !== null);
  const withStrain = series.filter((p) => p.strain !== null);

  const latestRec = withRec[withRec.length - 1] ?? null;
  const latestSleep = withSleep[withSleep.length - 1] ?? null;
  const latestStrainPt = withStrain[withStrain.length - 1] ?? null;

  const avg7Rec = mean(withRec.slice(-7).map((p) => p.recoveryPct!));
  const avg7Sleep = mean(withSleep.slice(-7).map((p) => p.sleepPct!));
  const avg7Strain = mean(withStrain.slice(-7).map((p) => p.strain!));

  return {
    latestRecoveryPct: latestRec?.recoveryPct ?? null,
    avg7dRecoveryPct: avg7Rec !== null ? Math.round(avg7Rec) : null,
    latestRecoveryDate: latestRec?.date ?? null,
    latestSleepPct: latestSleep?.sleepPct ?? null,
    avg7dSleepPct: avg7Sleep !== null ? Math.round(avg7Sleep) : null,
    latestSleepDate: latestSleep?.date ?? null,
    latestStrain: latestStrainPt?.strain ?? null,
    avg7dStrain: avg7Strain !== null ? round1(avg7Strain) : null,
    latestStrainDate: latestStrainPt?.date ?? null,
    latestCardioTrimp: latestStrainPt?.cardioTrimp ?? 0,
    latestMuscularInol: latestStrainPt?.muscularInol ?? 0,
    series,
  };
}

export interface DailyNutritionSummary {
  date: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  mealCount: number;
}

export function aggregateDailyNutrition(logs: FoodLog[]): DailyNutritionSummary[] {
  const map = new Map<string, DailyNutritionSummary>();
  for (const log of logs) {
    const existing = map.get(log.date) ?? {
      date: log.date,
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      fiberG: 0,
      mealCount: 0,
    };
    existing.calories += log.calories;
    existing.proteinG = round1(existing.proteinG + log.proteinG);
    existing.carbsG = round1(existing.carbsG + log.carbsG);
    existing.fatG = round1(existing.fatG + log.fatG);
    existing.fiberG = round1(existing.fiberG + (log.fiberG ?? 0));
    existing.mealCount += 1;
    map.set(log.date, existing);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface HealthAgeFactor {
  key: "vo2" | "rhr" | "hrv" | "sleep" | "zones" | "activity";
  label: string;
  valueLabel: string;
  deltaYears: number; // negative = younger, positive = older
  status: "younger" | "neutral" | "older";
}

export interface HealthAgeMetricDetail {
  key: string;
  category: "sleep" | "strain" | "fitness";
  label: string;
  unit: string;
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
  inverted?: boolean; // true when lower is better (e.g. RHR)
  avg6m: number | null;
  avg30d: number | null;
  avg6mLabel: string;
  avg30dLabel: string;
  deltaYears: number;
  status: "younger" | "neutral" | "older";
}

export interface HealthAgeHistoryPoint {
  date: string; // YYYY-MM-DD (Monday)
  chronologicalAge: number;
  healthAge: number;
  paceOfAging: number;
}

export interface HealthAgeSummary {
  chronologicalAge: number;
  healthAge: number;
  deltaYears: number; // negative = younger than chronological age
  paceOfAging: number; // -1.0x to 3.0x (1.0x = neutral, <1x = slower aging)
  updatedDate: string; // YYYY-MM-DD weekly anchor (most recent Monday)
  nextUpdateDate: string; // YYYY-MM-DD next Monday
  factors: HealthAgeFactor[];
  metrics: HealthAgeMetricDetail[];
  weeklyHistory: HealthAgeHistoryPoint[];
}

function getMostRecentMondayIso(isoDate: string): { monday: string; nextMonday: string } {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const daysSinceMonday = (dt.getUTCDay() + 6) % 7;
  const mon = new Date(dt.getTime() - daysSinceMonday * 86_400_000);
  const nextMon = new Date(mon.getTime() + 7 * 86_400_000);
  return {
    monday: mon.toISOString().slice(0, 10),
    nextMonday: nextMon.toISOString().slice(0, 10),
  };
}

function formatHoursMin(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/**
 * Transparent biological / physiological age estimate updated weekly (every Monday).
 * Uses 6-month (180d) rolling averages for Health Age and compares 30-day vs 6-month
 * averages for Pace of Aging (-1.0x to 3.0x) across Sleep, Strain, and Fitness pillars.
 */
/**
 * Derives personalized baseline sleep need (hours) from the user's last 90 days of
 * high-recovery nights (Recovery >= 67%). Falls back to 8.0h when < 7 green nights exist.
 */
export function computeAdaptiveSleepNeedHours(
  vitals: DailyVital[],
  workouts: Workout[],
): number {
  const scores = computeDailyHealthScores(vitals, workouts, 8);
  const sleepByDate = new Map(
    vitals
      .filter((v) => v.sleepDurationMin !== null && v.sleepDurationMin > 180)
      .map((v) => [v.date, v.sleepDurationMin! / 60]),
  );
  const greenNights = scores.series
    .slice(-90)
    .filter((p) => p.recoveryPct !== null && p.recoveryPct >= 67)
    .map((p) => sleepByDate.get(p.date))
    .filter((h): h is number => h !== undefined);

  if (greenNights.length < 7) return 8.0;
  const med = percentile(greenNights, 50);
  if (med === null) return 8.0;
  return round1(Math.max(6.5, Math.min(9.5, med)));
}

export function computeHealthAge(
  vitals: DailyVital[],
  workouts: Workout[],
  chronologicalAge = 30,
  sex: "male" | "female" | "not_specified" = "not_specified",
): HealthAgeSummary {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const allSorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const latestDate =
    allSorted[allSorted.length - 1]?.date ?? new Date().toISOString().slice(0, 10);
  const { monday, nextMonday } = getMostRecentMondayIso(latestDate);

  const computeStatsForSlice = (slice: DailyVital[], sliceWorkouts: Workout[]) => {
    const weeks = Math.max(1, slice.length / 7);

    // Sleep Consistency (%) from bedtime SD
    const bedtimes = slice
      .map((v) => v.bedtimeMinFromMidnight)
      .filter((n): n is number => n !== null);
    const bedSd = stdDev(bedtimes);
    const sleepConsistencyPct =
      bedSd !== null ? Math.round(clamp(100 - (bedSd / 120) * 60, 35, 100)) : null;

    // Hours of sleep
    const sleepHrsVals = slice
      .map((v) => (v.sleepDurationMin !== null ? v.sleepDurationMin / 60 : null))
      .filter((n): n is number => n !== null);
    const sleepHrs = mean(sleepHrsVals);

    // Weekly HR Zones 1-3 & 4-5 (hours/week)
    let z13Min = 0;
    let z45Min = 0;
    let hasZones = false;
    let strengthMin = 0;
    for (const w of sliceWorkouts) {
      if (w.hrZones) {
        hasZones = true;
        z13Min += w.hrZones.z1 + w.hrZones.z2 + w.hrZones.z3;
        z45Min += w.hrZones.z4 + w.hrZones.z5;
      }
      if (w.category === "strength") {
        strengthMin += w.durationMin;
      }
    }
    const azmTotal = slice.reduce((acc, v) => acc + (v.activeZoneMin ?? 0), 0);
    const z13HrsWk = hasZones
      ? round2(z13Min / 60 / weeks)
      : azmTotal > 0
        ? round2((azmTotal * 0.75) / 60 / weeks)
        : null;
    const z45HrsWk = hasZones
      ? round2(z45Min / 60 / weeks)
      : azmTotal > 0
        ? round2((azmTotal * 0.25) / 60 / weeks)
        : null;
    const strengthHrsWk = round2(strengthMin / 60 / weeks);

    // Steps
    const stepVals = slice.map((v) => v.steps).filter((n): n is number => n !== null);
    const stepsAvg = mean(stepVals);

    // VO2 Max, RHR, HRV
    const vo2Avg = mean(slice.map((v) => v.vo2Max).filter((n): n is number => n !== null));
    const rhrAvg = mean(slice.map((v) => v.restingHrBpm).filter((n): n is number => n !== null));
    const hrvAvg = mean(
      slice.map((v) => v.hrvRmssdMs).filter((n): n is number => n !== null && n > 0),
    );

    return {
      sleepConsistencyPct,
      sleepHrs,
      z13HrsWk,
      z45HrsWk,
      strengthHrsWk,
      stepsAvg,
      vo2Avg,
      rhrAvg,
      hrvAvg,
      sessionsPerWeek: sliceWorkouts.length / weeks,
    };
  };

  const evaluateAtAnchor = (anchorIso: string) => {
    const upTo = allSorted.filter((v) => v.date <= anchorIso);
    const effective = upTo.length >= 7 ? upTo : allSorted;
    const slice6m = effective.slice(-180);
    const slice30d = effective.slice(-30);

    const start6m = slice6m[0]?.date ?? "";
    const end6m = slice6m[slice6m.length - 1]?.date ?? anchorIso;
    const start30d = slice30d[0]?.date ?? "";

    const w6m = workouts.filter((w) => w.date >= start6m && w.date <= end6m);
    const w30d = workouts.filter((w) => w.date >= start30d && w.date <= end6m);

    const s6 = computeStatsForSlice(slice6m, w6m);
    const s30 = computeStatsForSlice(slice30d, w30d);

    const calcDeltas = (s: ReturnType<typeof computeStatsForSlice>) => {
      const dConsistency =
        s.sleepConsistencyPct !== null
          ? round1(clamp(-((s.sleepConsistencyPct - 70) / 30) * 2.1, -2.1, 1.8))
          : 0;
      const dSleepHrs =
        s.sleepHrs !== null
          ? round1(
              clamp(
                s.sleepHrs >= 7.5
                  ? -0.6 * Math.min(1, (s.sleepHrs - 7.0) / 1.0)
                  : (7.2 - s.sleepHrs) * 0.9,
                -1.0,
                1.8,
              ),
            )
          : 0;
      const dZ13 =
        s.z13HrsWk !== null
          ? round1(clamp(-((s.z13HrsWk - 1.5) / 1.5) * 0.8, -1.0, 0.8))
          : 0;
      const dZ45 =
        s.z45HrsWk !== null
          ? round1(clamp(-((s.z45HrsWk - 0.35) / 0.65) * 0.9, -1.0, 0.6))
          : 0;
      const dStrength = round1(clamp(-((s.strengthHrsWk - 0.75) / 1.75) * 1.6, -1.8, 0.8));
      const dSteps =
        s.stepsAvg !== null
          ? round1(clamp(-((s.stepsAvg - 7500) / 7500) * 1.0, -1.0, 1.0))
          : 0;
      const expectedVo2 =
        sex === "male"
          ? 50 - 0.38 * (chronologicalAge - 20)
          : sex === "female"
            ? 42 - 0.32 * (chronologicalAge - 20)
            : 46 - 0.35 * (chronologicalAge - 20);
      const dVo2 =
        s.vo2Avg !== null
          ? round1(clamp(-((s.vo2Avg - expectedVo2) / 3.5) * 2.1, -4.5, 4.5))
          : 0;
      const dRhr =
        s.rhrAvg !== null
          ? round1(clamp(((s.rhrAvg - 60) / 5) * 0.75, -2.0, 2.0))
          : 0;
      const expectedHrv = 62 * Math.exp(-0.018 * (chronologicalAge - 20));
      const dHrv =
        s.hrvAvg !== null
          ? round1(clamp(-(Math.log(s.hrvAvg) - Math.log(expectedHrv)) * 2.0, -1.5, 1.5))
          : 0;

      const total = round1(
        clamp(
          dConsistency + dSleepHrs + dZ13 + dZ45 + dStrength + dSteps + dVo2 + dRhr + dHrv,
          -12,
          12,
        ),
      );
      return {
        dConsistency,
        dSleepHrs,
        dZ13,
        dZ45,
        dStrength,
        dSteps,
        dVo2,
        dRhr,
        dHrv,
        total,
      };
    };

    const d6 = calcDeltas(s6);
    const d30 = calcDeltas(s30);

    // Pace of Aging (-1.0x to 3.0x): driven by 30d delta + shift vs 6m baseline
    const paceRaw = 1.0 + d30.total * 0.14 + (d30.total - d6.total) * 0.25;
    const paceOfAging = round1(clamp(paceRaw, -1.0, 3.0));
    const healthAge = round1(clamp(chronologicalAge + d6.total, 16, 100));

    return { s6, s30, d6, d30, healthAge, paceOfAging };
  };

  const current = evaluateAtAnchor(monday);
  const statusOf = (delta: number): "younger" | "neutral" | "older" =>
    delta <= -0.15 ? "younger" : delta >= 0.15 ? "older" : "neutral";

  const metrics: HealthAgeMetricDetail[] = [
    // SLEEP
    {
      key: "sleep_consistency",
      category: "sleep",
      label: "Sleep Consistency",
      unit: "%",
      min: 40,
      max: 100,
      minLabel: "40%",
      maxLabel: "100%",
      avg6m: current.s6.sleepConsistencyPct,
      avg30d: current.s30.sleepConsistencyPct,
      avg6mLabel: current.s6.sleepConsistencyPct !== null ? `${current.s6.sleepConsistencyPct}%` : "—",
      avg30dLabel: current.s30.sleepConsistencyPct !== null ? `${current.s30.sleepConsistencyPct}%` : "—",
      deltaYears: current.d6.dConsistency,
      status: statusOf(current.d6.dConsistency),
    },
    {
      key: "hours_of_sleep",
      category: "sleep",
      label: "Hours of Sleep",
      unit: "h",
      min: 5,
      max: 8.5,
      minLabel: "5h",
      maxLabel: "8.5h",
      avg6m: current.s6.sleepHrs !== null ? round2(current.s6.sleepHrs) : null,
      avg30d: current.s30.sleepHrs !== null ? round2(current.s30.sleepHrs) : null,
      avg6mLabel: current.s6.sleepHrs !== null ? `${formatHoursMin(current.s6.sleepHrs)} h` : "—",
      avg30dLabel: current.s30.sleepHrs !== null ? `${formatHoursMin(current.s30.sleepHrs)} h` : "—",
      deltaYears: current.d6.dSleepHrs,
      status: statusOf(current.d6.dSleepHrs),
    },
    // STRAIN
    {
      key: "hr_zones_1_3",
      category: "strain",
      label: "Time in HR Zones 1–3 (Weekly)",
      unit: "h",
      min: 0,
      max: 3.5,
      minLabel: "0h",
      maxLabel: "3.5h",
      avg6m: current.s6.z13HrsWk,
      avg30d: current.s30.z13HrsWk,
      avg6mLabel: current.s6.z13HrsWk !== null ? `${formatHoursMin(current.s6.z13HrsWk)} h` : "—",
      avg30dLabel: current.s30.z13HrsWk !== null ? `${formatHoursMin(current.s30.z13HrsWk)} h` : "—",
      deltaYears: current.d6.dZ13,
      status: statusOf(current.d6.dZ13),
    },
    {
      key: "hr_zones_4_5",
      category: "strain",
      label: "Time in HR Zones 4–5 (Weekly)",
      unit: "h",
      min: 0,
      max: 1.0,
      minLabel: "0h",
      maxLabel: "1h",
      avg6m: current.s6.z45HrsWk,
      avg30d: current.s30.z45HrsWk,
      avg6mLabel: current.s6.z45HrsWk !== null ? `${formatHoursMin(current.s6.z45HrsWk)} h` : "—",
      avg30dLabel: current.s30.z45HrsWk !== null ? `${formatHoursMin(current.s30.z45HrsWk)} h` : "—",
      deltaYears: current.d6.dZ45,
      status: statusOf(current.d6.dZ45),
    },
    {
      key: "strength_time",
      category: "strain",
      label: "Strength Activity Time (Weekly)",
      unit: "h",
      min: 0,
      max: 2.5,
      minLabel: "0h",
      maxLabel: "2.5h",
      avg6m: current.s6.strengthHrsWk,
      avg30d: current.s30.strengthHrsWk,
      avg6mLabel: `${formatHoursMin(current.s6.strengthHrsWk)} h`,
      avg30dLabel: `${formatHoursMin(current.s30.strengthHrsWk)} h`,
      deltaYears: current.d6.dStrength,
      status: statusOf(current.d6.dStrength),
    },
    {
      key: "steps",
      category: "strain",
      label: "Steps",
      unit: "steps",
      min: 0,
      max: 15000,
      minLabel: "0K",
      maxLabel: "15K",
      avg6m: current.s6.stepsAvg !== null ? Math.round(current.s6.stepsAvg) : null,
      avg30d: current.s30.stepsAvg !== null ? Math.round(current.s30.stepsAvg) : null,
      avg6mLabel:
        current.s6.stepsAvg !== null
          ? `${Math.round(current.s6.stepsAvg).toLocaleString("en-US")} steps`
          : "—",
      avg30dLabel:
        current.s30.stepsAvg !== null
          ? `${Math.round(current.s30.stepsAvg).toLocaleString("en-US")} steps`
          : "—",
      deltaYears: current.d6.dSteps,
      status: statusOf(current.d6.dSteps),
    },
    // FITNESS
    {
      key: "vo2_max",
      category: "fitness",
      label: "VO2 Max",
      unit: "mL/kg/min",
      min: 15,
      max: 70,
      minLabel: "15",
      maxLabel: "70",
      avg6m: current.s6.vo2Avg !== null ? round1(current.s6.vo2Avg) : null,
      avg30d: current.s30.vo2Avg !== null ? round1(current.s30.vo2Avg) : null,
      avg6mLabel: current.s6.vo2Avg !== null ? `${round1(current.s6.vo2Avg)} mL/kg/min` : "—",
      avg30dLabel: current.s30.vo2Avg !== null ? `${round1(current.s30.vo2Avg)} mL/kg/min` : "—",
      deltaYears: current.d6.dVo2,
      status: statusOf(current.d6.dVo2),
    },
    {
      key: "rhr",
      category: "fitness",
      label: "Resting Heart Rate",
      unit: "bpm",
      min: 40,
      max: 80,
      minLabel: "40 bpm",
      maxLabel: "80 bpm",
      inverted: true,
      avg6m: current.s6.rhrAvg !== null ? round1(current.s6.rhrAvg) : null,
      avg30d: current.s30.rhrAvg !== null ? round1(current.s30.rhrAvg) : null,
      avg6mLabel: current.s6.rhrAvg !== null ? `${round1(current.s6.rhrAvg)} bpm` : "—",
      avg30dLabel: current.s30.rhrAvg !== null ? `${round1(current.s30.rhrAvg)} bpm` : "—",
      deltaYears: current.d6.dRhr,
      status: statusOf(current.d6.dRhr),
    },
    {
      key: "hrv",
      category: "fitness",
      label: "HRV (RMSSD)",
      unit: "ms",
      min: 20,
      max: 90,
      minLabel: "20 ms",
      maxLabel: "90 ms",
      avg6m: current.s6.hrvAvg !== null ? round1(current.s6.hrvAvg) : null,
      avg30d: current.s30.hrvAvg !== null ? round1(current.s30.hrvAvg) : null,
      avg6mLabel: current.s6.hrvAvg !== null ? `${round1(current.s6.hrvAvg)} ms` : "—",
      avg30dLabel: current.s30.hrvAvg !== null ? `${round1(current.s30.hrvAvg)} ms` : "—",
      deltaYears: current.d6.dHrv,
      status: statusOf(current.d6.dHrv),
    },
  ];

  // Compact 6-driver summary for Overview card & MCP
  const factors: HealthAgeFactor[] = [
    {
      key: "vo2",
      label: "VO2 max",
      valueLabel: current.s6.vo2Avg !== null ? `${round1(current.s6.vo2Avg)} mL/kg/min` : "—",
      deltaYears: current.d6.dVo2,
      status: statusOf(current.d6.dVo2),
    },
    {
      key: "rhr",
      label: "Resting HR",
      valueLabel: current.s6.rhrAvg !== null ? `${round1(current.s6.rhrAvg)} bpm` : "—",
      deltaYears: current.d6.dRhr,
      status: statusOf(current.d6.dRhr),
    },
    {
      key: "hrv",
      label: "HRV (RMSSD)",
      valueLabel: current.s6.hrvAvg !== null ? `${round1(current.s6.hrvAvg)} ms` : "—",
      deltaYears: current.d6.dHrv,
      status: statusOf(current.d6.dHrv),
    },
    {
      key: "sleep",
      label: "Sleep",
      valueLabel:
        current.s6.sleepHrs !== null
          ? `${round1(current.s6.sleepHrs)}h · ${current.s6.sleepConsistencyPct ?? "—"}%`
          : "—",
      deltaYears: round1(current.d6.dConsistency + current.d6.dSleepHrs),
      status: statusOf(current.d6.dConsistency + current.d6.dSleepHrs),
    },
    {
      key: "zones",
      label: "HR zones / wk",
      valueLabel:
        current.s6.z13HrsWk !== null
          ? `${formatHoursMin(current.s6.z13HrsWk)} Z1–3 · ${formatHoursMin(current.s6.z45HrsWk ?? 0)} Z4–5`
          : "—",
      deltaYears: round1(current.d6.dZ13 + current.d6.dZ45),
      status: statusOf(current.d6.dZ13 + current.d6.dZ45),
    },
    {
      key: "activity",
      label: "Strength & steps",
      valueLabel: `${formatHoursMin(current.s6.strengthHrsWk)}h · ${current.s6.stepsAvg ? `${Math.round(current.s6.stepsAvg / 1000 * 10) / 10}k` : "—"}`,
      deltaYears: round1(current.d6.dStrength + current.d6.dSteps),
      status: statusOf(current.d6.dStrength + current.d6.dSteps),
    },
  ];

  // Build weekly Monday history (up to 26 weeks back from current Monday)
  const weeklyHistory: HealthAgeHistoryPoint[] = [];
  const earliestVitalDate = allSorted[0]?.date ?? monday;
  const monMs = Date.parse(`${monday}T00:00:00Z`);
  for (let w = 25; w >= 0; w--) {
    const dtIso = new Date(monMs - w * 7 * 86_400_000).toISOString().slice(0, 10);
    if (dtIso < earliestVitalDate) continue;
    const snap = evaluateAtAnchor(dtIso);
    // Chronological age ticks subtly forward across weeks (~0.019 yrs/wk)
    const chronoAtWeek = round1(chronologicalAge - (w * 7) / 365.25);
    weeklyHistory.push({
      date: dtIso,
      chronologicalAge: chronoAtWeek,
      healthAge: round1(clamp(chronoAtWeek + snap.d6.total, 16, 100)),
      paceOfAging: snap.paceOfAging,
    });
  }

  return {
    chronologicalAge,
    healthAge: current.healthAge,
    deltaYears: current.d6.total,
    paceOfAging: current.paceOfAging,
    updatedDate: monday,
    nextUpdateDate: nextMonday,
    factors,
    metrics,
    weeklyHistory,
  };
}

/* ═══════════════════════════════════════════════════════════════
   Training Balance:
   1. EWMA Acute:Chronic Workload Ratio (Williams et al., 2017 BJSM)
   2. Seiler Polarized Intensity Distribution (Seiler, 2010 IJSPP)
   ═══════════════════════════════════════════════════════════════ */

export interface TrainingBalanceReport {
  acwr: {
    ratio: number | null;
    acuteLoad: number;
    chronicLoad: number;
    zone: "detraining" | "sweet_spot" | "caution" | "spike" | "insufficient";
    label: string;
    summary: string;
  };
  polarization: {
    easyPct: number;
    moderatePct: number;
    hardPct: number;
    totalZoneMin: number;
    style: "polarized" | "pyramidal" | "threshold_heavy" | "insufficient";
    label: string;
    summary: string;
  };
}

export function computeTrainingBalance(
  vitals: DailyVital[],
  workouts: Workout[],
): TrainingBalanceReport {
  // 1. EWMA ACWR (lambda_a = 2/(7+1) = 0.25, lambda_c = 2/(28+1) = 0.069)
  const scores = computeDailyHealthScores(vitals, workouts);
  const dailyLoads = scores.series.map((s) => s.cardioTrimp + s.muscularInol * 10);

  let acute = 0;
  let chronic = 0;
  const lambdaA = 2 / (7 + 1);
  const lambdaC = 2 / (28 + 1);

  for (let i = 0; i < dailyLoads.length; i++) {
    const load = dailyLoads[i];
    if (i === 0) {
      acute = load;
      chronic = load;
    } else {
      acute = load * lambdaA + acute * (1 - lambdaA);
      chronic = load * lambdaC + chronic * (1 - lambdaC);
    }
  }

  let ratio: number | null = null;
  let zone: TrainingBalanceReport["acwr"]["zone"] = "insufficient";
  let acwrLabel = "Building baseline";
  let acwrSummary = "Need at least 14 days of workouts to estimate workload balance.";

  if (dailyLoads.length >= 14 && chronic >= 5) {
    ratio = round2(acute / chronic);
    if (ratio > 1.5) {
      zone = "spike";
      acwrLabel = "Load spike";
      acwrSummary = "Recent training jumped well above your 4-week base — consider an easier day to lower injury risk.";
    } else if (ratio > 1.3) {
      zone = "caution";
      acwrLabel = "Ramping fast";
      acwrSummary = "Workload is building quickly; keep recovery and sleep dialed in.";
    } else if (ratio >= 0.8) {
      zone = "sweet_spot";
      acwrLabel = "Sweet spot";
      acwrSummary = "Recent load matches your 4-week fitness base well (0.8–1.3 optimal range).";
    } else {
      zone = "detraining";
      acwrLabel = "Light / taper";
      acwrSummary = "Recent volume is lighter than your 4-week base — great for recovery or tapering.";
    }
  }

  // 2. Seiler 3-Zone Polarized Intensity Distribution (last 30 days — true cardio only, excludes sauna/recovery)
  const recent30 = filterByRange(workouts, "30d").filter(
    (w) => resolveActivityProfile(w).countsTowardCardioZones,
  );
  let easyMin = 0;
  let modMin = 0;
  let hardMin = 0;
  for (const w of recent30) {
    if (!w.hrZones) continue;
    easyMin += w.hrZones.z1 + w.hrZones.z2;
    modMin += w.hrZones.z3;
    hardMin += w.hrZones.z4 + w.hrZones.z5;
  }
  const totalZoneMin = Math.round(easyMin + modMin + hardMin);
  const easyPct = totalZoneMin > 0 ? Math.round((easyMin / totalZoneMin) * 100) : 0;
  const moderatePct = totalZoneMin > 0 ? Math.round((modMin / totalZoneMin) * 100) : 0;
  const hardPct = totalZoneMin > 0 ? Math.max(0, 100 - easyPct - moderatePct) : 0;

  let style: TrainingBalanceReport["polarization"]["style"] = "insufficient";
  let polLabel = "No HR zone data";
  let polSummary = "Track cardio workouts with heart rate to see your easy vs. hard balance.";

  if (totalZoneMin >= 30) {
    if (easyPct >= 70 && hardPct >= 10 && moderatePct <= 18) {
      style = "polarized";
      polLabel = "Polarized (80/20)";
      polSummary = "Strong aerobic base with focused hard sessions and minimal grey-zone fatigue.";
    } else if (moderatePct > 25) {
      style = "threshold_heavy";
      polLabel = "Grey-zone heavy";
      polSummary = "Lots of time in Zone 3 — slowing easy days down can improve recovery and speed.";
    } else {
      style = "pyramidal";
      polLabel = "Pyramidal";
      polSummary = "Balanced aerobic volume tapering from easy to moderate to high intensity.";
    }
  }

  return {
    acwr: {
      ratio,
      acuteLoad: Math.round(acute),
      chronicLoad: Math.round(chronic),
      zone,
      label: acwrLabel,
      summary: acwrSummary,
    },
    polarization: {
      easyPct,
      moderatePct,
      hardPct,
      totalZoneMin,
      style,
      label: polLabel,
      summary: polSummary,
    },
  };
}
