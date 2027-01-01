import { NextRequest, NextResponse } from "next/server";
import { isPostgresConfigured } from "@/db";
import { resolveActivityProfile } from "@/lib/activity-catalog";
import {
  aggregateDailyNutrition,
  computeDailyHealthScores,
  computeEarlyWarningStatus,
  computeSingleWorkoutStrain,
} from "@/lib/analytics";
import { calendarDateSchema, errorResponse } from "@/lib/api-validation";
import { computeBanisterStrainTarget } from "@/lib/ml-engine";
import { computeDailyNutritionQuality } from "@/lib/nutrition-quality";
import {
  getFoodLogs,
  getRoutines,
  getUserHealthStatus,
  getUserProfile,
  getVitals,
  getWorkouts,
} from "@/lib/store";
import type { DailyVital } from "@/types/health";

export const dynamic = "force-dynamic";

const RECENT_WORKOUTS = 20;

/** Placeholder so workouts still score on a day whose vitals have not synced yet. */
function emptyVital(date: string): DailyVital {
  return {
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
    weightKg: null,
    steps: null,
    activeZoneMin: null,
    activeKcal: null,
    source: "manual",
    syncedAt: new Date().toISOString(),
  };
}

/**
 * Everything the mobile Home, Train and Live tabs need in one request.
 * `?date=YYYY-MM-DD` (the phone's local day) picks the day for the `today*` blocks;
 * it defaults to the latest day with vitals, like the web Overview.
 */
export async function GET(req: NextRequest) {
  try {
    const requested = calendarDateSchema
      .optional()
      .parse(new URL(req.url).searchParams.get("date") ?? undefined);

    const [vitals, workouts, userStatus, profile, routines] = await Promise.all([
      getVitals(), // ascending by date
      getWorkouts(), // newest first
      getUserHealthStatus(),
      getUserProfile(),
      getRoutines(),
    ]);

    const latestDate =
      vitals[vitals.length - 1]?.date ?? new Date().toISOString().slice(0, 10);
    const date = requested ?? latestDate;
    const dayFood = await getFoodLogs({ startDate: date, endDate: date });

    const todayVital = vitals.find((v) => v.date === date) ?? null;
    const vitalsToDate = vitals.filter((v) => v.date <= date);
    const workoutsToDate = workouts.filter((w) => w.date <= date);
    const scoredVitals = todayVital ? vitalsToDate : [...vitalsToDate, emptyVital(date)];

    const score = computeDailyHealthScores(scoredVitals, workoutsToDate).series.find(
      (p) => p.date === date,
    );
    const nutrition = aggregateDailyNutrition(dayFood)[0];
    const quality = computeDailyNutritionQuality(date, dayFood);

    return NextResponse.json(
      {
        date,
        latestDate,
        profile,
        userStatus,
        storageMode: isPostgresConfigured() ? "postgres" : "local_demo",
        todayScores: {
          sleepPct: score?.sleepPct ?? null,
          recoveryPct: score?.recoveryPct ?? null,
          strain: score?.strain ?? null,
          banisterTarget: computeBanisterStrainTarget(
            scoredVitals,
            workoutsToDate,
            userStatus.status,
          ),
        },
        earlyWarning: computeEarlyWarningStatus(vitalsToDate),
        todayVital,
        todayActivities: workouts
          .filter((w) => w.date === date)
          .reverse() // chronological
          .map((w) => {
            const activity = resolveActivityProfile(w);
            return {
              ...w,
              strain: computeSingleWorkoutStrain(w),
              activityLabel: activity.label,
              isRecoveryModality: activity.isRecoveryModality,
            };
          }),
        todayNutrition: {
          calories: nutrition?.calories ?? 0,
          proteinG: nutrition?.proteinG ?? 0,
          carbsG: nutrition?.carbsG ?? 0,
          fatG: nutrition?.fatG ?? 0,
          fiberG: nutrition?.fiberG ?? 0,
          mealCount: nutrition?.mealCount ?? 0,
          targets: {
            calories: profile.calorieTarget,
            proteinG: profile.proteinTargetG,
            carbsG: profile.carbsTargetG,
            fatG: profile.fatTargetG,
          },
          aheiScore: quality.score,
          aheiTier: quality.tier,
        },
        routines,
        recentWorkouts: workouts.slice(0, RECENT_WORKOUTS),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return errorResponse(err, "Loading mobile bootstrap");
  }
}
