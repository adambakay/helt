import { describe, expect, it } from "vitest";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  aggregateDailyNutrition,
  aggregateWeeklyWorkouts,
  buildExerciseProgression,
  buildRollingSeries,
  buildTrainingLoadVsRecovery,
  computeCardioStats,
  computeEarlyWarningStatus,
  computeHevyPersonalRecords,
  computeMetricStats,
  computeSleepAnalytics,
  estimate1RM,
} from "@/lib/analytics";
import { mapHevyWorkout } from "@/lib/integrations/hevy";
import { createBaselineMcpServer } from "@/lib/mcp/server";
import { generateSeedDataset } from "@/lib/seed-data";
import { deduplicateWorkouts, mergeDailyVital } from "@/lib/store";
import type { Workout } from "@/types/health";

describe("Analytics, Early Warning, Sleep & Fitness", () => {
  const dataset = generateSeedDataset(180, new Date("2026-12-30T00:00:00Z"));

  it("generates 180 days of coherent vitals, workouts, and nutrition", () => {
    expect(dataset.vitals).toHaveLength(180);
    expect(dataset.workouts.length).toBeGreaterThan(80);
    expect(dataset.foodLogs.length).toBeGreaterThan(50);
  });

  it("computes rolling 30d trend and p10-p90 baseline bands", () => {
    const hrvSeries = buildRollingSeries(dataset.vitals, (v) => v.hrvRmssdMs);
    expect(hrvSeries).toHaveLength(180);
    const last = hrvSeries[hrvSeries.length - 1];
    expect(last.rolling30d).not.toBeNull();
    expect(last.p90!).toBeGreaterThan(last.p10!);

    const stats = computeMetricStats(dataset.vitals, "HRV", "ms", (v) => v.hrvRmssdMs);
    expect(stats.avg30d).not.toBeNull();
    expect(stats.avg90d).not.toBeNull();
  });

  it("computes Plews/Altini ln(RMSSD) SWC and multi-metric vital outliers", () => {
    const normalReport = computeEarlyWarningStatus(dataset.vitals);
    expect(normalReport.lnRmssd7d).not.toBeNull();
    expect(normalReport.lnRmssdSwcLow).not.toBeNull();
    expect(normalReport.outliers).toHaveLength(5);

    // Simulate an acute illness day (HRV crashes, RHR spikes, Skin Temp spikes)
    const stressed = dataset.vitals.map((v, idx) =>
      idx === dataset.vitals.length - 1
        ? { ...v, hrvRmssdMs: 28, restingHrBpm: 68, skinTempDeltaC: 1.2, respiratoryRateRpm: 17.5 }
        : v,
    );
    const warningReport = computeEarlyWarningStatus(stressed);
    expect(warningReport.outlierCount).toBeGreaterThanOrEqual(2);
    expect(warningReport.alertLevel).toBe("warning");
  });

  it("computes sleep regularity, midpoint, and 14d rolling sleep debt", () => {
    const sleep = computeSleepAnalytics(dataset.vitals, 7.5);
    expect(sleep.avgDurationHours30d).not.toBeNull();
    expect(sleep.bedtimeStdDevMin30d).not.toBeNull();
    expect(sleep.avgBedtime).toMatch(/^\d{2}:\d{2}$/);
    expect(sleep.current14dDebtHours).not.toBeNull();
  });

  it("computes Epley e1RM, Hevy PRs, Cardio stats, and Load vs Recovery", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 6)).toBe(120);

    const bench = buildExerciseProgression(dataset.workouts, "Barbell Bench Press");
    expect(bench.length).toBeGreaterThan(10);
    expect(bench[bench.length - 1].bestE1RmKg).toBeGreaterThanOrEqual(bench[0].bestE1RmKg);

    const prs = computeHevyPersonalRecords(dataset.workouts);
    expect(prs.length).toBeGreaterThan(3);

    const cardio = computeCardioStats(dataset.workouts);
    expect(cardio.sessions30d).toBeGreaterThan(0);
    expect(cardio.distanceKm30d).toBeGreaterThan(0);

    const loadRec = buildTrainingLoadVsRecovery(dataset.vitals, dataset.workouts);
    expect(loadRec.length).toBeGreaterThan(15);
    expect(loadRec[loadRec.length - 1].avgHrvMs).not.toBeNull();

    const weekly = aggregateWeeklyWorkouts(dataset.workouts);
    expect(weekly.length).toBeGreaterThan(20);
  });

  it("deduplicates overlapping Apple Health / Google Health / Hevy workouts", () => {
    const hevyLift: Workout = {
      id: "hevy_1",
      externalId: "hevy:1",
      source: "hevy",
      category: "strength",
      title: "Upper A",
      startedAt: "2026-12-29T07:30:00Z",
      endedAt: "2026-12-29T08:30:00Z",
      date: "2026-12-29",
      durationMin: 60,
      volumeKg: 8200,
      totalSets: 16,
      distanceKm: null,
      avgPaceMinPerKm: null,
      avgHrBpm: null,
      maxHrBpm: null,
      activeKcal: null,
      hrZones: null,
      exercises: [],
      notes: null,
    };

    const appleDuplicate: Workout = {
      ...hevyLift,
      id: "aw_1",
      externalId: "apple_health:1",
      source: "apple_health",
      title: "Traditional Strength Training",
      startedAt: "2026-12-29T07:32:00Z",
      volumeKg: null,
      totalSets: null,
      avgHrBpm: 124,
      activeKcal: 410,
    };

    const merged = deduplicateWorkouts([hevyLift], [appleDuplicate]);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe("hevy");
    expect(merged[0].volumeKg).toBe(8200);
    // Enriched with Apple Watch HR & kcal without duplicating the session!
    expect(merged[0].avgHrBpm).toBe(124);
    expect(merged[0].activeKcal).toBe(410);
  });

  it("prevents Apple Health secondary vitals from overwriting Fitbit/Google Health overnight vitals", () => {
    const fitbitDay = dataset.vitals[0];
    const applePush = {
      ...fitbitDay,
      hrvRmssdMs: 99,
      restingHrBpm: 72,
      vo2Max: 51.2,
      source: "apple_health" as const,
    };
    const merged = mergeDailyVital(fitbitDay, applePush, true);
    expect(merged.hrvRmssdMs).toBe(fitbitDay.hrvRmssdMs);
    expect(merged.restingHrBpm).toBe(fitbitDay.restingHrBpm);
    const expectedVo2 =
      fitbitDay.vo2Max !== null
        ? Math.round(((fitbitDay.vo2Max + 51.2) / 2) * 10) / 10
        : 51.2;
    expect(merged.vo2Max).toBe(expectedVo2);
  });

  it("maps Hevy API workout payloads accurately", () => {
    const mapped = mapHevyWorkout({
      id: "w_123",
      title: "Upper Strength",
      start_time: "2026-12-28T07:00:00Z",
      end_time: "2026-12-28T08:00:00Z",
      exercises: [
        {
          title: "Barbell Bench Press",
          sets: [
            { index: 0, type: "warmup", weight_kg: 50, reps: 8, rpe: 6 },
            { index: 1, type: "normal", weight_kg: 80, reps: 5, rpe: 8.5 },
          ],
        },
      ],
    });

    expect(mapped.externalId).toBe("hevy:w_123");
    expect(mapped.durationMin).toBe(60);
    expect(mapped.volumeKg).toBe(800);
    expect(mapped.totalSets).toBe(2);
    expect(mapped.category).toBe("strength");
  });

  it("aggregates daily nutrition totals", () => {
    const daily = aggregateDailyNutrition(dataset.foodLogs);
    expect(daily.length).toBe(21);
    expect(daily[0].calories).toBeGreaterThan(1200);
  });

  it("runs all 4 N-of-1 adaptive ML models cleanly on longitudinal data", async () => {
    const {
      computePersonalRecoveryDrivers,
      computeMultivariateAnomaly,
      computeBanisterStrainTarget,
      computeAdaptiveTdee,
    } = await import("@/lib/ml-engine");

    const drivers = computePersonalRecoveryDrivers(dataset.vitals, dataset.workouts);
    expect(drivers.sampleDays).toBeGreaterThan(100);
    expect(drivers.stage).toBe("personalized");
    expect(drivers.drivers.length).toBe(7);

    const anomaly = computeMultivariateAnomaly(dataset.vitals);
    expect(anomaly.mahalanobisDistance).not.toBeNull();
    expect(anomaly.dimensionsUsed).toBeGreaterThanOrEqual(4);

    const banister = computeBanisterStrainTarget(dataset.vitals, dataset.workouts, "active");
    expect(banister.fatigueHalfLifeHours).toBeGreaterThan(10);
    expect(banister.recommendedStrainMax).toBeGreaterThan(banister.recommendedStrainMin);

    const sickBanister = computeBanisterStrainTarget(dataset.vitals, dataset.workouts, "sick");
    expect(sickBanister.readinessState).toBe("recover");
    expect(sickBanister.recommendedStrainMax).toBeLessThanOrEqual(6);

    const tdee = computeAdaptiveTdee(dataset.vitals, dataset.foodLogs, {
      birthDate: "1996-01-01",
      chronologicalAge: 30,
      sex: "not_specified",
      heightCm: 175,
      units: "metric",
      calorieTarget: 2200,
      proteinTargetG: 165,
      carbsTargetG: 248,
      fatTargetG: 61,
      updatedAt: new Date().toISOString(),
    });
    expect(tdee.estimatedTdee).toBeGreaterThan(1500);
    expect(tdee.estimatedTdee).toBeLessThan(4500);
  });

  it("scores AHEI-based food quality positively for whole foods and penalizes ultra-processed/alcohol", async () => {
    const { computeDailyNutritionQuality } = await import("@/lib/nutrition-quality");
    const clean = computeDailyNutritionQuality("2026-12-30", [
      {
        id: "1",
        loggedAt: "2026-12-30T12:00:00Z",
        date: "2026-12-30",
        mealType: "lunch",
        description: "Grilled salmon, quinoa, broccoli, olive oil, and berries",
        calories: 720,
        proteinG: 50,
        carbsG: 65,
        fatG: 26,
        fiberG: 14,
        source: "ui",
        notes: null,
      },
    ]);
    const processed = computeDailyNutritionQuality("2026-12-30", [
      {
        id: "2",
        loggedAt: "2026-12-30T20:00:00Z",
        date: "2026-12-30",
        mealType: "dinner",
        description: "Bacon hot dog, french fries, soda, and beer",
        calories: 1100,
        proteinG: 25,
        carbsG: 120,
        fatG: 48,
        fiberG: 2,
        source: "ui",
        notes: null,
      },
    ]);
    expect(clean.score).toBeGreaterThanOrEqual(75);
    expect(clean.tier).toBe("optimal");
    expect(processed.score!).toBeLessThan(clean.score!);
    expect(processed.negativePoints).toBeLessThan(0);
  });
});

describe("Streamable HTTP MCP Server", () => {
  async function rpc(method: string, params: Record<string, unknown> = {}) {
    const server = createBaselineMcpServer();
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);

    const req = new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
    });

    const res = await transport.handleRequest(req);
    expect(res.status).toBe(200);
    return res.json();
  }

  it("lists all 9 health, activity & food logging tools", async () => {
    const body = await rpc("tools/list");
    const names = (body.result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "get_vitals_trends",
        "compare_periods",
        "get_recent_workouts",
        "get_nutrition_summary",
        "search_food",
        "log_food",
        "delete_food_log",
        "log_activity",
        "reclassify_activity",
      ]),
    );
  });

  it("logs a sauna session via MCP as a zero-strain recovery modality", async () => {
    const res = await rpc("tools/call", {
      name: "log_activity",
      arguments: {
        activityType: "sauna",
        durationMin: 20,
        date: "2026-12-30",
        avgHrBpm: 128,
      },
    });
    const parsed = JSON.parse(res.result.content[0].text);
    expect(parsed.status).toBe("logged");
    expect(parsed.physiologicalClass).toBe("thermal_recovery");
    expect(parsed.strainMultiplier).toBe(0);
    expect(parsed.isRecoveryModality).toBe(true);
    expect(parsed.activity.category).toBe("recovery");
  });

  it("logs and deletes a food entry through MCP", async () => {
    const createdRes = await rpc("tools/call", {
      name: "log_food",
      arguments: {
        description: "Test MCP Meal: Salmon & Rice",
        calories: 650,
        proteinG: 45,
        carbsG: 65,
        fatG: 20,
        mealType: "dinner",
        date: "2026-12-30",
      },
    });
    const parsed = JSON.parse(createdRes.result.content[0].text);
    expect(parsed.status).toBe("logged");
    expect(parsed.foodLog.source).toBe("mcp");

    const delRes = await rpc("tools/call", {
      name: "delete_food_log",
      arguments: { id: parsed.foodLog.id },
    });
    const delParsed = JSON.parse(delRes.result.content[0].text);
    expect(delParsed.deleted).toBe(true);
  });
});
