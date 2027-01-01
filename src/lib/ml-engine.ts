import {
  aggregateDailyNutrition,
  computeDailyHealthScores,
  mean,
  round1,
  round2,
  stdDev,
} from "@/lib/analytics";
import { resolveActivityProfile } from "@/lib/activity-catalog";
import type {
  DailyVital,
  FoodLog,
  UserHealthStatusKind,
  UserProfile,
  Workout,
} from "@/types/health";

// ---------------------------------------------------------------------------
// Small-matrix linear algebra helpers (pure TypeScript, zero dependencies)
// ---------------------------------------------------------------------------

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  if (n === 0 || b.length !== n) return null;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting for numerical stability
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  if (n === 0) return null;
  const inv: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let col = 0; col < n; col++) {
    const e = Array(n).fill(0);
    e[col] = 1;
    const x = solveLinearSystem(A, e);
    if (!x) return null;
    for (let r = 0; r < n; r++) inv[r][col] = x[r];
  }
  return inv;
}

// ---------------------------------------------------------------------------
// 1. Personal Recovery Drivers — Bayesian Shrinkage + L2 Ridge Regression
// ---------------------------------------------------------------------------

export interface PersonalRecoveryDriver {
  key: string;
  label: string;
  /** Estimated Recovery % change per +1 SD of this feature */
  impactPctPerSd: number;
  /** Human-friendly description of direction */
  direction: "positive" | "negative" | "neutral";
  unitHint: string;
  /** Weight blend between population prior (0) and personal data (1) */
  personalWeight: number;
}

export interface PersonalRecoveryDriversReport {
  sampleDays: number;
  confidencePct: number;
  stage: "learning" | "calibrating" | "personalized";
  r2: number | null;
  drivers: PersonalRecoveryDriver[];
}

interface FeatureDef {
  key: string;
  label: string;
  unitHint: string;
  priorBetaPctPerSd: number; // Population prior in Recovery % points per +1 SD
}

const RECOVERY_FEATURES: FeatureDef[] = [
  { key: "sleep_hrs", label: "Sleep duration", unitHint: "+1 SD sleep", priorBetaPctPerSd: 4.5 },
  { key: "bedtime_drift", label: "Late / irregular bedtime", unitHint: "+1 SD drift", priorBetaPctPerSd: -3.2 },
  { key: "cardio_z13", label: "Aerobic cardio (Z1–3)", unitHint: "prev day", priorBetaPctPerSd: 1.4 },
  { key: "cardio_z45", label: "High-intensity (Z4–5)", unitHint: "prev day", priorBetaPctPerSd: -2.8 },
  { key: "strength_sets", label: "Strength volume", unitHint: "prev day sets", priorBetaPctPerSd: -1.8 },
  { key: "recovery_modality", label: "Recovery modality (sauna / mobility)", unitHint: "prev day min", priorBetaPctPerSd: 2.0 },
  { key: "steps", label: "Daily steps", unitHint: "prev day", priorBetaPctPerSd: 0.9 },
];

export function computePersonalRecoveryDrivers(
  vitals: DailyVital[],
  workouts: Workout[],
): PersonalRecoveryDriversReport {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const scores = computeDailyHealthScores(sorted, workouts);
  const recByDate = new Map(
    scores.series
      .filter((s) => s.recoveryPct !== null)
      .map((s) => [s.date, s.recoveryPct!]),
  );

  // Aggregate workouts by date (separating cardio load from thermal/restorative recovery modalities)
  const wByDate = new Map<string, { z13: number; z45: number; sets: number; recoveryMin: number }>();
  for (const w of workouts) {
    const profile = resolveActivityProfile(w);
    const cur = wByDate.get(w.date) ?? { z13: 0, z45: 0, sets: 0, recoveryMin: 0 };
    if (profile.isRecoveryModality) {
      cur.recoveryMin += w.durationMin;
    } else {
      if (w.hrZones && profile.strainMultiplier > 0) {
        cur.z13 += (w.hrZones.z1 + w.hrZones.z2 + w.hrZones.z3) * profile.strainMultiplier;
        cur.z45 += (w.hrZones.z4 + w.hrZones.z5) * profile.strainMultiplier;
      } else if (w.category === "cardio" && profile.strainMultiplier > 0) {
        cur.z13 += w.durationMin * 0.8 * profile.strainMultiplier;
      }
      const workingSets = w.exercises.reduce(
        (sum, ex) => sum + ex.sets.filter((s) => s.type !== "warmup").length,
        0,
      );
      cur.sets += workingSets || (w.category === "strength" ? (w.totalSets ?? 12) : 0);
    }
    wByDate.set(w.date, cur);
  }

  // Rolling 30d bedtime reference
  const rows: { x: number[]; y: number }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const today = sorted[i];
    const prev = sorted[i - 1];
    const rec = recByDate.get(today.date);
    if (rec === undefined || today.sleepDurationMin === null) continue;

    const priorBeds = sorted
      .slice(Math.max(0, i - 30), i)
      .map((v) => v.bedtimeMinFromMidnight)
      .filter((n): n is number => n !== null);
    const avgBed = mean(priorBeds);
    const bedDrift =
      today.bedtimeMinFromMidnight !== null && avgBed !== null
        ? Math.abs(today.bedtimeMinFromMidnight - avgBed)
        : 0;

    const prevW = wByDate.get(prev.date) ?? { z13: 0, z45: 0, sets: 0, recoveryMin: 0 };
    rows.push({
      x: [
        today.sleepDurationMin / 60,
        bedDrift,
        prevW.z13,
        prevW.z45,
        prevW.sets,
        prevW.recoveryMin,
        (prev.steps ?? 0) / 1000,
      ],
      y: rec,
    });
  }

  const n = rows.length;
  // Bayesian shrinkage weight: 0 at 0 days, 0.5 at 45 days, 0.8 at 180 days
  const personalWeight = round2(n / (n + 45));
  const confidencePct = Math.min(100, Math.round((n / 90) * 100));
  const stage: PersonalRecoveryDriversReport["stage"] =
    n < 21 ? "learning" : n < 60 ? "calibrating" : "personalized";

  const p = RECOVERY_FEATURES.length;
  let fittedBetas: number[] | null = null;
  let r2: number | null = null;

  if (n >= 14) {
    const yMean = rows.reduce((s, r) => s + r.y, 0) / n;
    const xMeans = Array(p).fill(0);
    const xSds = Array(p).fill(1);
    for (let j = 0; j < p; j++) {
      const col = rows.map((r) => r.x[j]);
      xMeans[j] = mean(col) ?? 0;
      const sd = stdDev(col) ?? 0;
      xSds[j] = sd > 1e-6 ? sd : 1;
    }

    // Standardize X and center Y
    const Z = rows.map((r) => r.x.map((v, j) => (v - xMeans[j]) / xSds[j]));
    const yc = rows.map((r) => r.y - yMean);

    // Ridge normal equations: (Z^T Z + lambda I) beta = Z^T yc
    const lambda = 12.0; // strong L2 regularization for N-of-1 stability
    const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
    const Xty: number[] = Array(p).fill(0);

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < p; j++) {
        Xty[j] += Z[i][j] * yc[i];
        for (let k = 0; k < p; k++) {
          XtX[j][k] += Z[i][j] * Z[i][k];
        }
      }
    }
    for (let j = 0; j < p; j++) XtX[j][j] += lambda;

    const beta = solveLinearSystem(XtX, Xty);
    if (beta) {
      fittedBetas = beta;
      let ssRes = 0;
      let ssTot = 0;
      for (let i = 0; i < n; i++) {
        let pred = 0;
        for (let j = 0; j < p; j++) pred += Z[i][j] * beta[j];
        ssRes += (yc[i] - pred) ** 2;
        ssTot += yc[i] ** 2;
      }
      r2 = ssTot > 1e-6 ? round2(Math.max(0, Math.min(1, 1 - ssRes / ssTot))) : null;
    }
  }

  const drivers: PersonalRecoveryDriver[] = RECOVERY_FEATURES.map((feat, j) => {
    const empirical = fittedBetas ? fittedBetas[j] : feat.priorBetaPctPerSd;
    const blended =
      personalWeight * empirical + (1 - personalWeight) * feat.priorBetaPctPerSd;
    const clamped = round1(Math.max(-12, Math.min(12, blended)));
    const direction: PersonalRecoveryDriver["direction"] =
      clamped >= 0.6 ? "positive" : clamped <= -0.6 ? "negative" : "neutral";
    return {
      key: feat.key,
      label: feat.label,
      impactPctPerSd: clamped,
      direction,
      unitHint: feat.unitHint,
      personalWeight,
    };
  }).sort((a, b) => Math.abs(b.impactPctPerSd) - Math.abs(a.impactPctPerSd));

  return {
    sampleDays: n,
    confidencePct,
    stage,
    r2,
    drivers,
  };
}

// ---------------------------------------------------------------------------
// 2. Multivariate Illness / Overtraining Detector — Mahalanobis Distance
// ---------------------------------------------------------------------------

export interface MultivariateAnomalyReport {
  date: string | null;
  mahalanobisDistance: number | null;
  thresholdWatch: number;
  thresholdWarning: number;
  dimensionsUsed: number;
  sampleDays: number;
  level: "normal" | "watch" | "warning" | "insufficient";
  topContributors: { label: string; zScore: number }[];
}

export function computeMultivariateAnomaly(
  vitals: DailyVital[],
): MultivariateAnomalyReport {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  if (!latest || sorted.length < 15) {
    return {
      date: latest?.date ?? null,
      mahalanobisDistance: null,
      thresholdWatch: 2.8,
      thresholdWarning: 3.5,
      dimensionsUsed: 0,
      sampleDays: sorted.length,
      level: "insufficient",
      topContributors: [],
    };
  }

  const metricDefs: {
    label: string;
    extract: (v: DailyVital) => number | null;
    adverseSign: number; // +1 if high is bad, -1 if low is bad
  }[] = [
    {
      label: "HRV",
      extract: (v) => (v.hrvRmssdMs !== null && v.hrvRmssdMs > 0 ? Math.log(v.hrvRmssdMs) : null),
      adverseSign: -1,
    },
    { label: "Resting HR", extract: (v) => v.restingHrBpm, adverseSign: 1 },
    { label: "Skin temp", extract: (v) => v.skinTempDeltaC, adverseSign: 1 },
    { label: "Resp. rate", extract: (v) => v.respiratoryRateRpm, adverseSign: 1 },
    { label: "SpO2", extract: (v) => v.spo2Pct, adverseSign: -1 },
  ];

  const baselineSlice = sorted.slice(Math.max(0, sorted.length - 61), sorted.length - 1);

  // Keep only metrics present on latest day AND with >= 14 baseline points
  const activeDefs = metricDefs.filter((def) => {
    if (def.extract(latest) === null) return false;
    const count = baselineSlice.filter((v) => def.extract(v) !== null).length;
    return count >= 14;
  });

  const k = activeDefs.length;
  if (k < 2) {
    return {
      date: latest.date,
      mahalanobisDistance: null,
      thresholdWatch: 2.6,
      thresholdWarning: 3.3,
      dimensionsUsed: k,
      sampleDays: baselineSlice.length,
      level: "insufficient",
      topContributors: [],
    };
  }

  // Compute means & SDs on baseline
  const means = activeDefs.map((d) => {
    const vals = baselineSlice.map(d.extract).filter((n): n is number => n !== null);
    return mean(vals) ?? 0;
  });
  const sds = activeDefs.map((d) => {
    const vals = baselineSlice.map(d.extract).filter((n): n is number => n !== null);
    const s = stdDev(vals) ?? 1;
    return s > 1e-5 ? s : 1;
  });

  // Build standardized baseline vectors (imputing individual missing entries to 0 = baseline mean)
  const Z = baselineSlice.map((v) =>
    activeDefs.map((d, j) => {
      const val = d.extract(v);
      return val !== null ? (val - means[j]) / sds[j] : 0;
    }),
  );

  // Regularized correlation/covariance matrix: Sigma_reg = (1 - alpha) * S + alpha * I
  const alpha = 0.2;
  const cov: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
  for (let i = 0; i < Z.length; i++) {
    for (let r = 0; r < k; r++) {
      for (let c = 0; c < k; c++) {
        cov[r][c] += Z[i][r] * Z[i][c];
      }
    }
  }
  const denom = Math.max(1, Z.length - 1);
  for (let r = 0; r < k; r++) {
    for (let c = 0; c < k; c++) {
      cov[r][c] = (1 - alpha) * (cov[r][c] / denom) + (r === c ? alpha : 0);
    }
  }

  const covInv = invertMatrix(cov);
  const zLatest = activeDefs.map((d, j) => ((d.extract(latest) as number) - means[j]) / sds[j]);

  // Only count adverse direction shifts strongly so positive recovery (high HRV / low RHR) isn't flagged as illness
  const zAdverse = zLatest.map((z, j) => {
    const signed = z * activeDefs[j].adverseSign;
    return signed > 0 ? z : z * 0.25;
  });

  let dmSquared = 0;
  if (covInv) {
    for (let r = 0; r < k; r++) {
      for (let c = 0; c < k; c++) {
        dmSquared += zAdverse[r] * covInv[r][c] * zAdverse[c];
      }
    }
  } else {
    dmSquared = zAdverse.reduce((s, z) => s + z * z, 0);
  }

  const dm = round2(Math.sqrt(Math.max(0, dmSquared)));
  // Chi-square critical sqrt values for df = 2..5 (approx p<0.05 watch, p<0.01 warning)
  const watchMap: Record<number, number> = { 2: 2.45, 3: 2.8, 4: 3.08, 5: 3.33 };
  const warnMap: Record<number, number> = { 2: 3.03, 3: 3.37, 4: 3.64, 5: 3.88 };
  const thresholdWatch = watchMap[k] ?? 3.1;
  const thresholdWarning = warnMap[k] ?? 3.7;

  const level: MultivariateAnomalyReport["level"] =
    dm >= thresholdWarning ? "warning" : dm >= thresholdWatch ? "watch" : "normal";

  const topContributors = activeDefs
    .map((d, j) => ({
      label: d.label,
      zScore: round2(zLatest[j]),
      adverse: zLatest[j] * d.adverseSign,
    }))
    .filter((c) => c.adverse > 0.75)
    .sort((a, b) => b.adverse - a.adverse)
    .slice(0, 3)
    .map(({ label, zScore }) => ({ label, zScore }));

  return {
    date: latest.date,
    mahalanobisDistance: dm,
    thresholdWatch,
    thresholdWarning,
    dimensionsUsed: k,
    sampleDays: baselineSlice.length,
    level,
    topContributors,
  };
}

// ---------------------------------------------------------------------------
// 3. Adaptive Banister Impulse-Response — Personal Fatigue Decay & Strain Target
// ---------------------------------------------------------------------------

export interface BanisterStrainTargetReport {
  fatigueHalfLifeHours: number;
  fittedTauDays: number;
  fitCorrelation: number | null;
  sampleDays: number;
  stage: "learning" | "calibrating" | "personalized";
  currentFatigueRatio: number; // 1.0 = typical baseline fatigue
  readinessState: "primed" | "balanced" | "fatigued" | "recover";
  recommendedStrainMin: number;
  recommendedStrainMax: number;
}

export function computeBanisterStrainTarget(
  vitals: DailyVital[],
  workouts: Workout[],
  userStatus: UserHealthStatusKind = "active",
): BanisterStrainTargetReport {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const scores = computeDailyHealthScores(sorted, workouts);
  const series = scores.series;
  const n = series.length;

  // Map strain -> linear load proxy (inverse of 21*(1-exp(-load/160)))
  const loads = series.map((s) => {
    if (s.strain === null || s.strain <= 0) return 0;
    const ratio = Math.min(0.98, s.strain / 21);
    return -160 * Math.log(1 - ratio);
  });

  // Fit personal fatigue decay constant tau (days) by maximizing correlation with next-day HRV/Recovery dip
  const candidateTaus = [1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0];
  let bestTau = 2.0; // standard physiological prior (~33h half-life)
  let bestCorr = -1;

  const hrvByIdx = sorted.map((v) =>
    v.hrvRmssdMs !== null && v.hrvRmssdMs > 0 ? Math.log(v.hrvRmssdMs) : null,
  );

  if (n >= 21) {
    for (const tau of candidateTaus) {
      const decay = Math.exp(-1 / tau);
      let fat = 0;
      const pairs: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        if (i >= 7 && hrvByIdx[i] !== null) {
          pairs.push([fat, hrvByIdx[i]!]);
        }
        fat = fat * decay + loads[i];
      }
      if (pairs.length < 14) continue;
      const fx = pairs.map((p) => p[0]);
      const hy = pairs.map((p) => p[1]);
      const mx = mean(fx) ?? 0;
      const my = mean(hy) ?? 0;
      const sx = stdDev(fx) ?? 0;
      const sy = stdDev(hy) ?? 0;
      if (sx < 1e-6 || sy < 1e-6) continue;
      let cov = 0;
      for (let i = 0; i < pairs.length; i++) cov += (fx[i] - mx) * (hy[i] - my);
      // Fatigue negatively correlates with ln(RMSSD), so negate correlation
      const negCorr = -(cov / ((pairs.length - 1) * sx * sy));
      if (negCorr > bestCorr) {
        bestCorr = negCorr;
        bestTau = tau;
      }
    }
  }

  // Blend fitted tau with 2.0d prior via Bayesian shrinkage
  const w = n / (n + 45);
  const effectiveTau = round2(w * bestTau + (1 - w) * 2.0);
  const fatigueHalfLifeHours = Math.round(effectiveTau * Math.LN2 * 24);

  // Compute current fatigue vs 30d mean fatigue
  const decay = Math.exp(-1 / effectiveTau);
  const fatSeries: number[] = [];
  let fat = 0;
  for (let i = 0; i < n; i++) {
    fat = fat * decay + loads[i];
    fatSeries.push(fat);
  }
  const latestFat = fatSeries[fatSeries.length - 1] ?? 0;
  const meanFat30 = mean(fatSeries.slice(-30)) ?? 1;
  const currentFatigueRatio = round2(meanFat30 > 1 ? latestFat / meanFat30 : 1.0);

  const latestRec = scores.latestRecoveryPct ?? 65;
  let readinessState: BanisterStrainTargetReport["readinessState"] = "balanced";
  let minS = 9.0;
  let maxS = 13.5;

  if (userStatus === "sick" || userStatus === "injured") {
    readinessState = "recover";
    minS = 0.0;
    maxS = 5.5;
  } else if (userStatus === "on_break") {
    readinessState = "balanced";
    minS = 4.0;
    maxS = 9.0;
  } else if (latestRec >= 67 && currentFatigueRatio <= 1.15) {
    readinessState = "primed";
    minS = 13.0;
    maxS = 17.5;
  } else if (latestRec < 34 || currentFatigueRatio >= 1.35) {
    readinessState = "fatigued";
    minS = 4.0;
    maxS = 8.5;
  } else {
    readinessState = "balanced";
    minS = 9.0;
    maxS = 13.5;
  }

  return {
    fatigueHalfLifeHours,
    fittedTauDays: effectiveTau,
    fitCorrelation: bestCorr > -0.5 ? round2(bestCorr) : null,
    sampleDays: n,
    stage: n < 21 ? "learning" : n < 60 ? "calibrating" : "personalized",
    currentFatigueRatio,
    readinessState,
    recommendedStrainMin: round1(minS),
    recommendedStrainMax: round1(maxS),
  };
}

// ---------------------------------------------------------------------------
// 4. Adaptive TDEE / Kalman Energy Balance (Hall et al. / MacroFactor style)
// ---------------------------------------------------------------------------

export interface AdaptiveTdeeReport {
  estimatedTdee: number;
  priorTdee: number;
  weightTrendKgPerWeek: number | null;
  avgLoggedCalories: number | null;
  loggedDaysUsed: number;
  weighInsUsed: number;
  confidencePct: number;
  stage: "learning" | "calibrating" | "personalized";
}

export function computeAdaptiveTdee(
  vitals: DailyVital[],
  foodLogs: FoodLog[],
  profile: UserProfile,
): AdaptiveTdeeReport {
  const sorted = [...vitals].sort((a, b) => a.date.localeCompare(b.date));
  const weights = sorted
    .filter((v) => v.weightKg !== null && v.weightKg !== undefined && v.weightKg > 30)
    .map((v) => ({ date: v.date, kg: v.weightKg! }));

  const latestWeightKg = weights[weights.length - 1]?.kg ?? 75;
  const avgSteps30 =
    mean(
      sorted
        .slice(-30)
        .map((v) => v.steps)
        .filter((n): n is number => n !== null),
    ) ?? 7500;

  // Mifflin-St Jeor BMR prior + activity factor derived from 30d steps
  const sexOffset =
    profile.sex === "male" ? 5 : profile.sex === "female" ? -161 : -78;
  const bmr =
    10 * latestWeightKg + 6.25 * profile.heightCm - 5 * profile.chronologicalAge + sexOffset;
  const activityFactor = Math.max(1.25, Math.min(1.75, 1.2 + (avgSteps30 / 10000) * 0.35));
  const priorTdee = Math.round(bmr * activityFactor);

  // Logged nutrition days in last 35 days (exclude partial logs < 800 kcal)
  const dailyFood = aggregateDailyNutrition(foodLogs)
    .slice(-35)
    .filter((d) => d.calories >= 800);
  const loggedDaysUsed = dailyFood.length;
  const avgLoggedCalories =
    loggedDaysUsed > 0
      ? Math.round(dailyFood.reduce((s, d) => s + d.calories, 0) / loggedDaysUsed)
      : null;

  // Compute linear weight trend (kg/week) over last 42 days of weigh-ins
  const recentWeights = weights.slice(-20);
  let weightTrendKgPerWeek: number | null = null;
  if (recentWeights.length >= 3) {
    const t0 = Date.parse(`${recentWeights[0].date}T00:00:00Z`);
    const xs = recentWeights.map(
      (w) => (Date.parse(`${w.date}T00:00:00Z`) - t0) / (7 * 86_400_000),
    );
    const ys = recentWeights.map((w) => w.kg);
    const spanWeeks = xs[xs.length - 1] - xs[0];
    if (spanWeeks >= 1.0) {
      const mx = mean(xs) ?? 0;
      const my = mean(ys) ?? 0;
      let num = 0;
      let den = 0;
      for (let i = 0; i < xs.length; i++) {
        num += (xs[i] - mx) * (ys[i] - my);
        den += (xs[i] - mx) ** 2;
      }
      if (den > 1e-6) {
        weightTrendKgPerWeek = round2(Math.max(-2, Math.min(2, num / den)));
      }
    }
  }

  // Adaptive TDEE = Intake - (WeightDeltaKgPerWeek * 7700 / 7), shrunk toward priorTdee
  let estimatedTdee = priorTdee;
  if (avgLoggedCalories !== null && weightTrendKgPerWeek !== null && loggedDaysUsed >= 5) {
    const empiricalTdee = avgLoggedCalories - (weightTrendKgPerWeek * 7700) / 7;
    const clampedEmpirical = Math.max(1200, Math.min(4800, empiricalTdee));
    const blend = loggedDaysUsed / (loggedDaysUsed + 14);
    estimatedTdee = Math.round(blend * clampedEmpirical + (1 - blend) * priorTdee);
  }

  const hasBoth = loggedDaysUsed >= 5 && weightTrendKgPerWeek !== null;
  const confidencePct = hasBoth
    ? Math.min(100, Math.round((loggedDaysUsed / 21) * 100))
    : Math.min(35, Math.round((loggedDaysUsed / 14) * 35));
  const stage: AdaptiveTdeeReport["stage"] =
    !hasBoth || loggedDaysUsed < 10
      ? "learning"
      : loggedDaysUsed < 21
        ? "calibrating"
        : "personalized";

  return {
    estimatedTdee,
    priorTdee,
    weightTrendKgPerWeek,
    avgLoggedCalories,
    loggedDaysUsed,
    weighInsUsed: recentWeights.length,
    confidencePct,
    stage,
  };
}
