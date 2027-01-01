import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/auth";
import { classifyHrZone } from "@/lib/hr-zones";
import { recordSyncRun, upsertVitals, upsertWorkouts } from "@/lib/store";
import type {
  DailyVital,
  HrZonesMinutes,
  Workout,
  WorkoutCardioDetails,
  WorkoutHrPoint,
  WorkoutSplit,
} from "@/types/health";

interface RawAppleSplitItem {
  index?: number;
  activeDuration?: number;
  elapsedDuration?: number;
  duration?: number;
  pace?: number;
  avgHeartRate?: number;
  metrics?: {
    paceKilometre?: { qty?: number };
    heartRateAverage?: { qty?: number };
  };
}

interface RawAppleSplitGroup {
  targetDistance?: { qty?: number; units?: string };
  items?: RawAppleSplitItem[];
  // Also allow flat split items directly
  duration?: number;
  pace?: number;
  avgHeartRate?: number;
}

interface RawAppleWorkout {
  id?: string;
  name?: string;
  title?: string;
  start?: string;
  startedAt?: string;
  end?: string;
  endedAt?: string;
  duration?: number; // seconds (Health Auto Export) or minutes
  durationMin?: number;
  distance?: { qty?: number; units?: string } | number;
  distanceKm?: number;
  avgHeartRate?: { qty?: number } | number;
  avgHrBpm?: number;
  maxHeartRate?: { qty?: number } | number;
  maxHrBpm?: number;
  heartRateData?: Array<{ date?: string; qty?: number; Avg?: number; Max?: number }>;
  activeEnergyBurned?: { qty?: number; units?: string } | number;
  activeKcal?: number;
  totalEnergy?: { qty?: number; units?: string } | number;
  totalEnergyBurned?: { qty?: number; units?: string } | number;
  elevationUp?: { qty?: number; units?: string } | number;
  elevationAscended?: { qty?: number; units?: string } | number;
  stepCount?: { qty?: number } | number | unknown[];
  stepCadence?: { qty?: number } | number;
  cadence?: { qty?: number } | number;
  runningCadence?: { qty?: number } | number;
  avgPower?: { qty?: number } | number;
  runningPower?: { qty?: number } | number;
  temperature?: { qty?: number; units?: string } | number;
  humidity?: { qty?: number } | number;
  splits?: RawAppleSplitGroup[];
  hrZones?: HrZonesMinutes;
}

interface RawAppleMetric {
  name?: string;
  units?: string;
  data?: Array<{ date?: string; qty?: number; avg?: number }>;
}

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.APPLE_HEALTH_INGEST_KEY?.trim();
  if (!secret) return isOpenDemo();
  const auth = req.headers.get("authorization");
  const apiKey = req.headers.get("x-api-key");
  return auth === `Bearer ${secret}` || apiKey === secret;
}

function numVal(v: { qty?: number } | number | undefined): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof v.qty === "number" && Number.isFinite(v.qty)) {
    return v.qty;
  }
  return null;
}

function parseActiveKcal(
  v: { qty?: number; units?: string } | number | undefined,
): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (v && typeof v === "object" && typeof v.qty === "number" && Number.isFinite(v.qty)) {
    const u = (v.units ?? "kcal").toLowerCase();
    return u === "kj" ? Math.round(v.qty / 4.184) : Math.round(v.qty);
  }
  return null;
}

function summarizeAppleHeartRate(
  samples: RawAppleWorkout["heartRateData"],
  startedAt: string,
  durationMin: number,
): {
  avgHr: number | null;
  maxHr: number | null;
  zones: HrZonesMinutes | null;
  hrSeries: WorkoutHrPoint[];
} {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { avgHr: null, maxHr: null, zones: null, hrSeries: [] };
  }
  const vals = samples
    .map((s) => ({
      timeMs: s.date ? Date.parse(s.date) : 0,
      bpm: typeof s.qty === "number" ? s.qty : typeof s.Avg === "number" ? s.Avg : null,
      max: typeof s.Max === "number" ? s.Max : null,
    }))
    .filter((s): s is { timeMs: number; bpm: number; max: number | null } =>
      s.bpm !== null && Number.isFinite(s.bpm) && s.bpm >= 30 && s.bpm <= 240,
    )
    .sort((a, b) => a.timeMs - b.timeMs);

  if (vals.length === 0) return { avgHr: null, maxHr: null, zones: null, hrSeries: [] };

  const avgHr = Math.round(vals.reduce((a, b) => a + b.bpm, 0) / vals.length);
  const maxHr = Math.round(Math.max(...vals.map((v) => v.max ?? v.bpm)));
  const buckets = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };

  const add = (bpm: number, mins: number) => {
    buckets[classifyHrZone(bpm)] += mins;
  };

  const hasTimes = vals.length > 1 && vals[0].timeMs > 0 && vals[vals.length - 1].timeMs > vals[0].timeMs;
  if (hasTimes) {
    for (let i = 0; i < vals.length; i++) {
      const next = vals[i + 1];
      const delta = next ? (next.timeMs - vals[i].timeMs) / 60_000 : 0.05;
      const clamped = Math.max(0, Math.min(2, delta));
      if (clamped > 0) add(vals[i].bpm, clamped);
    }
  } else {
    const per = durationMin / vals.length;
    for (const v of vals) add(v.bpm, per);
  }

  // Downsample to ~72 points for HR timeline chart
  const startMs = Date.parse(startedAt);
  const step = Math.max(1, Math.ceil(vals.length / 72));
  const hrSeries: WorkoutHrPoint[] = [];
  for (let i = 0; i < vals.length; i += step) {
    const slice = vals.slice(i, i + step);
    const mean = Math.round(slice.reduce((a, b) => a + b.bpm, 0) / slice.length);
    const mid = slice[Math.floor(slice.length / 2)];
    const min =
      hasTimes && !Number.isNaN(startMs)
        ? Math.max(0, Math.round(((mid.timeMs - startMs) / 60_000) * 10) / 10)
        : Math.round(((i / Math.max(1, vals.length - 1)) * durationMin) * 10) / 10;
    hrSeries.push({ min, bpm: mean });
  }

  return {
    avgHr,
    maxHr,
    zones: {
      z1: Math.round(buckets.z1),
      z2: Math.round(buckets.z2),
      z3: Math.round(buckets.z3),
      z4: Math.round(buckets.z4),
      z5: Math.round(buckets.z5),
    },
    hrSeries,
  };
}

function parseDistanceKm(w: RawAppleWorkout): number | null {
  if (typeof w.distanceKm === "number") return Math.round(w.distanceKm * 100) / 100;
  if (typeof w.distance === "number") {
    return w.distance > 100 ? Math.round((w.distance / 1000) * 100) / 100 : Math.round(w.distance * 100) / 100;
  }
  if (w.distance && typeof w.distance === "object" && typeof w.distance.qty === "number") {
    const u = (w.distance.units ?? "km").toLowerCase();
    const qty = w.distance.qty;
    if (u === "m" || u === "meters") return Math.round((qty / 1000) * 100) / 100;
    if (u === "mi" || u === "miles") return Math.round(qty * 1.60934 * 100) / 100;
    return Math.round(qty * 100) / 100;
  }
  return null;
}

function inferCategory(title: string): Workout["category"] {
  const lower = title.toLowerCase();
  if (lower.includes("strength") || lower.includes("weight") || lower.includes("lift")) {
    return "strength";
  }
  if (
    lower.includes("run") ||
    lower.includes("cycl") ||
    lower.includes("bike") ||
    lower.includes("swim") ||
    lower.includes("row") ||
    lower.includes("hike") ||
    lower.includes("walk") ||
    lower.includes("cardio")
  ) {
    return "cardio";
  }
  return "other";
}

function parseAppleSplits(raw: RawAppleWorkout["splits"]): WorkoutSplit[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;

  // Health Auto Export nests splits in groups by unit (1 km, 1 mi) with `items`
  const kmGroup =
    raw.find((g) => g.items && g.targetDistance?.units?.toLowerCase() === "km") ??
    raw.find((g) => Array.isArray(g.items) && g.items.length > 0);

  const items: RawAppleSplitItem[] = kmGroup?.items ?? (raw as RawAppleSplitItem[]);
  const parsed: WorkoutSplit[] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const s = items[idx];
    const dur =
      typeof s.activeDuration === "number"
        ? s.activeDuration
        : typeof s.elapsedDuration === "number"
          ? s.elapsedDuration
          : typeof s.duration === "number"
            ? s.duration
            : 0;
    const paceSecPerKm = s.metrics?.paceKilometre?.qty;
    const paceMinPerKm =
      typeof paceSecPerKm === "number" && paceSecPerKm > 0
        ? Math.round((paceSecPerKm / 60) * 100) / 100
        : typeof s.pace === "number"
          ? Math.round(s.pace * 100) / 100
          : null;
    const avgHr =
      typeof s.metrics?.heartRateAverage?.qty === "number"
        ? Math.round(s.metrics.heartRateAverage.qty)
        : typeof s.avgHeartRate === "number"
          ? Math.round(s.avgHeartRate)
          : null;

    if (dur <= 0 && paceMinPerKm === null) continue;
    parsed.push({
      index: s.index ?? idx + 1,
      durationSec: Math.round(dur),
      paceMinPerKm,
      avgHrBpm: avgHr,
    });
  }

  return parsed.length > 0 ? parsed : undefined;
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = new Date().toISOString();
  try {
    const body = await req.json();
    const rawWorkouts: RawAppleWorkout[] =
      body?.data?.workouts ?? body?.workouts ?? [];
    const rawMetrics: RawAppleMetric[] =
      body?.data?.metrics ?? body?.metrics ?? [];

    // Index daily running_power by date so runs without inline power still get avgPowerW
    const runningPowerByDate = new Map<string, number>();
    for (const m of rawMetrics) {
      if ((m.name ?? "").toLowerCase() === "running_power") {
        for (const pt of m.data ?? []) {
          const val = pt.qty ?? pt.avg;
          if (pt.date && typeof val === "number" && Number.isFinite(val)) {
            runningPowerByDate.set(pt.date.slice(0, 10), Math.round(val));
          }
        }
      }
    }

    const mappedWorkouts: Workout[] = [];
    for (const w of rawWorkouts) {
      const title = w.title ?? w.name ?? "Apple Watch Workout";
      const lowerTitle = title.toLowerCase().trim();
      // Skip casual walks (user disabled walking detection)
      if (lowerTitle === "walk" || lowerTitle === "walking" || lowerTitle === "outdoor walk" || lowerTitle === "indoor walk") {
        continue;
      }

      const startIso = w.startedAt ?? w.start;
      if (!startIso) continue;
      const startDate = new Date(startIso);
      if (Number.isNaN(startDate.getTime())) continue;

      let durationMin = w.durationMin ?? 0;
      if (!durationMin && typeof w.duration === "number") {
        // Health Auto Export sends duration in seconds
        durationMin = w.duration > 300 ? Math.round(w.duration / 60) : Math.round(w.duration);
      }
      const endDate =
        w.endedAt || w.end
          ? new Date((w.endedAt ?? w.end)!)
          : new Date(startDate.getTime() + Math.max(1, durationMin) * 60_000);
      if (!durationMin) {
        durationMin = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 60_000));
      }

      const dateKey = startDate.toISOString().slice(0, 10);
      const distanceKm = parseDistanceKm(w);
      const avgPaceMinPerKm =
        distanceKm && distanceKm > 0.2 && lowerTitle.includes("run")
          ? Math.round((durationMin / distanceKm) * 100) / 100
          : null;
      const hrSummary = summarizeAppleHeartRate(w.heartRateData, startDate.toISOString(), durationMin);
      const avgHr = w.avgHrBpm ?? numVal(w.avgHeartRate) ?? hrSummary.avgHr;
      const maxHr = w.maxHrBpm ?? numVal(w.maxHeartRate) ?? hrSummary.maxHr;
      const kcal = w.activeKcal ?? parseActiveKcal(w.activeEnergyBurned);
      const totalKcal = parseActiveKcal(w.totalEnergy) ?? parseActiveKcal(w.totalEnergyBurned);
      const elevationGainM = numVal(w.elevationUp) ?? numVal(w.elevationAscended);
      const stepCountVal = Array.isArray(w.stepCount) ? null : numVal(w.stepCount);
      const avgCadenceSpm =
        numVal(w.stepCadence) ??
        numVal(w.runningCadence) ??
        numVal(w.cadence) ??
        (stepCountVal && durationMin > 0 ? Math.round(stepCountVal / durationMin) : null);
      const avgPowerW =
        numVal(w.runningPower) ??
        numVal(w.avgPower) ??
        (lowerTitle.includes("run") ? (runningPowerByDate.get(dateKey) ?? null) : null);
      const tempRaw = numVal(w.temperature);
      const tempUnits =
        w.temperature && typeof w.temperature === "object"
          ? (w.temperature.units ?? "degC").toLowerCase()
          : "degc";
      const temperatureC =
        tempRaw !== null
          ? tempUnits.includes("f")
            ? Math.round((((tempRaw - 32) * 5) / 9) * 10) / 10
            : Math.round(tempRaw * 10) / 10
          : null;
      const humidityPct = numVal(w.humidity);
      const pacePer100mSec =
        distanceKm && distanceKm > 0.05 && lowerTitle.includes("swim")
          ? Math.round((durationMin * 60) / (distanceKm * 10))
          : null;

      const splits = parseAppleSplits(w.splits);

      const cardioDetails: WorkoutCardioDetails | null =
        elevationGainM !== null ||
        avgCadenceSpm !== null ||
        avgPowerW !== null ||
        totalKcal !== null ||
        temperatureC !== null ||
        humidityPct !== null ||
        pacePer100mSec !== null ||
        hrSummary.hrSeries.length > 0 ||
        (splits && splits.length > 0)
          ? {
              elevationGainM: elevationGainM !== null ? Math.round(elevationGainM) : null,
              avgCadenceSpm: avgCadenceSpm !== null ? Math.round(avgCadenceSpm) : null,
              avgPowerW: avgPowerW !== null ? Math.round(avgPowerW) : null,
              totalKcal,
              temperatureC,
              humidityPct: humidityPct !== null ? Math.round(humidityPct) : null,
              pacePer100mSec,
              hrSeries: hrSummary.hrSeries.length > 0 ? hrSummary.hrSeries : undefined,
              splits,
            }
          : null;

      const extId = w.id ? `apple_health:${w.id}` : `apple_health:${startDate.toISOString()}`;

      mappedWorkouts.push({
        id: `aw_${crypto.createHash("sha1").update(extId).digest("hex").slice(0, 12)}`,
        externalId: extId,
        source: "apple_health",
        category: inferCategory(title),
        title,
        startedAt: startDate.toISOString(),
        endedAt: endDate.toISOString(),
        date: startDate.toISOString().slice(0, 10),
        durationMin,
        volumeKg: null,
        totalSets: null,
        distanceKm,
        avgPaceMinPerKm,
        avgHrBpm: avgHr !== null ? Math.round(avgHr) : null,
        maxHrBpm: maxHr !== null ? Math.round(maxHr) : null,
        activeKcal: kcal !== null ? Math.round(kcal) : null,
        hrZones: w.hrZones ?? hrSummary.zones,
        cardioDetails,
        exercises: [],
        notes: "Synced from Apple Health",
      });
    }

    // Parse VO2 max or fallback daily vitals from Health Auto Export metrics
    const vitalsByDate = new Map<string, DailyVital>();
    const ensureDay = (date: string): DailyVital => {
      const existing = vitalsByDate.get(date);
      if (existing) return existing;
      const blank: DailyVital = {
        date,
        hrvRmssdMs: null,
        restingHrBpm: null,
        sleepDurationMin: null,
        sleepDeepMin: null,
        sleepRemMin: null,
        sleepLightMin: null,
        sleepAwakeMin: null,
        sleepEfficiencyPct: null,
        bedtimeMinFromMidnight: null,
        wakeMinFromMidnight: null,
        spo2Pct: null,
        respiratoryRateRpm: null,
        skinTempDeltaC: null,
        vo2Max: null,
        steps: null,
        activeZoneMin: null,
        activeKcal: null,
        source: "apple_health",
        syncedAt: new Date().toISOString(),
      };
      vitalsByDate.set(date, blank);
      return blank;
    };

    for (const metric of rawMetrics) {
      const name = (metric.name ?? "").toLowerCase();
      for (const pt of metric.data ?? []) {
        if (!pt.date) continue;
        const dateKey = pt.date.slice(0, 10);
        const val = pt.qty ?? pt.avg;
        if (typeof val !== "number" || !Number.isFinite(val)) continue;
        if (name.includes("vo2") || name.includes("cardio_fitness")) {
          ensureDay(dateKey).vo2Max = Math.round(val * 10) / 10;
        } else if (name.includes("resting_heart_rate")) {
          ensureDay(dateKey).restingHrBpm = Math.round(val * 10) / 10;
        } else if (name.includes("heart_rate_variability")) {
          ensureDay(dateKey).hrvRmssdMs = Math.round(val * 10) / 10;
        } else if (name.includes("blood_oxygen")) {
          const pct = val <= 1 ? val * 100 : val;
          ensureDay(dateKey).spo2Pct = Math.round(pct * 10) / 10;
        } else if (name.includes("respiratory_rate")) {
          ensureDay(dateKey).respiratoryRateRpm = Math.round(val * 10) / 10;
        } else if (name === "step_count" || name.includes("steps")) {
          const day = ensureDay(dateKey);
          day.steps = (day.steps ?? 0) + Math.round(val);
        } else if (name === "weight_body_mass" || name === "body_mass" || name === "weight") {
          const u = (metric.units ?? "kg").toLowerCase();
          const kg = u.includes("lb") ? val * 0.45359237 : val;
          if (kg >= 30 && kg <= 250) {
            ensureDay(dateKey).weightKg = Math.round(kg * 10) / 10;
          }
        }
      }
    }

    const wCount = await upsertWorkouts(mappedWorkouts);
    const vCount = await upsertVitals([...vitalsByDate.values()], {
      fillMissingOnly: true,
    });

    const run = await recordSyncRun({
      provider: "apple_health",
      status: "success",
      recordsSynced: wCount + vCount,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      workoutsIngested: wCount,
      vitalsUpdated: vCount,
      syncRun: run,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid Apple Health payload";
    await recordSyncRun({
      provider: "apple_health",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
