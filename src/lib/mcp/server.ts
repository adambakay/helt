import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  aggregateDailyNutrition,
  aggregateWeeklyWorkouts,
  buildExerciseProgression,
  computeEarlyWarningStatus,
  computeHealthAge,
  computeMetricStats,
  computeSleepAnalytics,
  filterByRange,
  mean,
  round1,
} from "@/lib/analytics";
import {
  computeAdaptiveTdee,
  computeBanisterStrainTarget,
  computeMultivariateAnomaly,
  computePersonalRecoveryDrivers,
} from "@/lib/ml-engine";
import { computeDailyNutritionQuality } from "@/lib/nutrition-quality";
import { searchFoodDatabase } from "@/lib/integrations/food-database";
import {
  ACTIVITY_CATALOG,
  resolveActivityProfile,
} from "@/lib/activity-catalog";
import {
  createFoodLog,
  createManualActivity,
  deleteFoodLog,
  getFoodLogs,
  getUserHealthStatus,
  getUserProfile,
  getVitals,
  getWorkouts,
  reclassifyWorkout,
} from "@/lib/store";
import type { TimeRangeKey } from "@/types/health";

export function createBaselineMcpServer(): McpServer {
  const server = new McpServer({
    name: "helt",
    version: "0.1.0",
  });

  server.registerTool(
    "get_vitals_trends",
    {
      title: "Get Vitals & Long-Term Trends",
      description:
        "Retrieve long-term physiological vitals (HRV, resting heart rate, sleep duration & stages, SpO2, respiratory rate, skin temperature delta, steps, active zone minutes) with rolling 7d/30d/90d averages and p10-p90 baselines. Avoids gamified daily scores.",
      inputSchema: {
        range: z
          .enum(["30d", "90d", "180d", "365d", "all"])
          .default("90d")
          .describe("Time horizon to analyze."),
        startDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Optional explicit start date (YYYY-MM-DD). Overrides range."),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Optional explicit end date (YYYY-MM-DD)."),
        includeDailySeries: z
          .boolean()
          .default(false)
          .describe("Include individual daily rows in addition to rolling trend summaries."),
      },
    },
    async ({ range, startDate, endDate, includeDailySeries }) => {
      const [allVitals, allWorkouts, allFood, userStatus, profile] = await Promise.all([
        getVitals({ startDate, endDate }),
        getWorkouts(),
        getFoodLogs(),
        getUserHealthStatus(),
        getUserProfile(),
      ]);
      const vitals =
        startDate || endDate
          ? allVitals
          : filterByRange(allVitals, range as TimeRangeKey);

      const summary = {
        userStatus,
        healthAge: computeHealthAge(
          allVitals,
          allWorkouts,
          profile.chronologicalAge,
          profile.sex,
        ),
        personalModels: {
          recoveryDrivers: computePersonalRecoveryDrivers(allVitals, allWorkouts),
          multivariateAnomaly: computeMultivariateAnomaly(allVitals),
          banisterStrainTarget: computeBanisterStrainTarget(
            allVitals,
            allWorkouts,
            userStatus.status,
          ),
          adaptiveTdee: computeAdaptiveTdee(allVitals, allFood, profile),
        },
        window: {
          days: vitals.length,
          startDate: vitals[0]?.date ?? null,
          endDate: vitals[vitals.length - 1]?.date ?? null,
        },
        earlyWarning: computeEarlyWarningStatus(allVitals),
        sleepAnalytics: (() => {
          const s = computeSleepAnalytics(allVitals);
          return { ...s, series: undefined };
        })(),
        metrics: {
          hrvRmssd: computeMetricStats(vitals, "HRV (RMSSD)", "ms", (v) => v.hrvRmssdMs),
          restingHr: computeMetricStats(vitals, "Resting Heart Rate", "bpm", (v) => v.restingHrBpm),
          sleepHours: computeMetricStats(vitals, "Sleep Duration", "hours", (v) =>
            v.sleepDurationMin !== null ? round1(v.sleepDurationMin / 60) : null,
          ),
          deepSleepMin: computeMetricStats(vitals, "Deep Sleep", "min", (v) => v.sleepDeepMin),
          remSleepMin: computeMetricStats(vitals, "REM Sleep", "min", (v) => v.sleepRemMin),
          spo2: computeMetricStats(vitals, "SpO2", "%", (v) => v.spo2Pct),
          respiratoryRate: computeMetricStats(
            vitals,
            "Respiratory Rate",
            "rpm",
            (v) => v.respiratoryRateRpm,
          ),
          skinTempDelta: computeMetricStats(
            vitals,
            "Skin Temp Delta",
            "°C",
            (v) => v.skinTempDeltaC,
          ),
          steps: computeMetricStats(vitals, "Daily Steps", "steps", (v) => v.steps),
          activeZoneMin: computeMetricStats(
            vitals,
            "Active Zone Minutes",
            "min",
            (v) => v.activeZoneMin,
          ),
        },
        dailySeries: includeDailySeries ? vitals : undefined,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
      };
    },
  );

  server.registerTool(
    "compare_periods",
    {
      title: "Compare Two Date Periods",
      description:
        "Compare physiological vitals, workout frequency/volume, and nutrition between two date ranges (e.g., last 30 days vs prior 30 days).",
      inputSchema: {
        periodAStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodAEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodBStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodBEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      },
    },
    async ({ periodAStart, periodAEnd, periodBStart, periodBEnd }) => {
      const [vitalsA, vitalsB, workoutsA, workoutsB, foodA, foodB] = await Promise.all([
        getVitals({ startDate: periodAStart, endDate: periodAEnd }),
        getVitals({ startDate: periodBStart, endDate: periodBEnd }),
        getWorkouts({ startDate: periodAStart, endDate: periodAEnd }),
        getWorkouts({ startDate: periodBStart, endDate: periodBEnd }),
        getFoodLogs({ startDate: periodAStart, endDate: periodAEnd }),
        getFoodLogs({ startDate: periodBStart, endDate: periodBEnd }),
      ]);

      const summarize = (
        v: typeof vitalsA,
        w: typeof workoutsA,
        f: typeof foodA,
      ) => {
        const dailyFood = aggregateDailyNutrition(f);
        const avgOrNull = (arr: (number | null)[]) => {
          const m = mean(arr.filter((x): x is number => x !== null));
          return m !== null ? round1(m) : null;
        };
        return {
          daysWithVitals: v.length,
          hrvMs: avgOrNull(v.map((x) => x.hrvRmssdMs)),
          restingHrBpm: avgOrNull(v.map((x) => x.restingHrBpm)),
          sleepHours: avgOrNull(v.map((x) => (x.sleepDurationMin !== null ? x.sleepDurationMin / 60 : null))),
          spo2Pct: avgOrNull(v.map((x) => x.spo2Pct)),
          respiratoryRateRpm: avgOrNull(v.map((x) => x.respiratoryRateRpm)),
          steps: avgOrNull(v.map((x) => x.steps)),
          workoutCount: w.length,
          totalStrengthVolumeKg: Math.round(
            w.reduce((acc, item) => acc + (item.volumeKg ?? 0), 0),
          ),
          avgDailyCalories: avgOrNull(dailyFood.map((d) => d.calories)),
          avgDailyProteinG: avgOrNull(dailyFood.map((d) => d.proteinG)),
        };
      };

      const result = {
        periodA: { start: periodAStart, end: periodAEnd, ...summarize(vitalsA, workoutsA, foodA) },
        periodB: { start: periodBStart, end: periodBEnd, ...summarize(vitalsB, workoutsB, foodB) },
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_recent_workouts",
    {
      title: "Get Workouts & Hevy Strength Progression",
      description:
        "Retrieve synced Hevy strength workouts and Fitbit/Google Health cardio sessions, weekly volume summaries, and optional progression for a specific lift (e.g. 'Barbell Bench Press', 'Barbell Back Squat').",
      inputSchema: {
        range: z.enum(["30d", "90d", "180d", "365d", "all"]).default("90d"),
        exerciseName: z
          .string()
          .optional()
          .describe("Optional exact exercise name to inspect e1RM and volume progression."),
        limit: z.number().int().min(1).max(100).default(20),
      },
    },
    async ({ range, exerciseName, limit }) => {
      const all = await getWorkouts();
      const filtered = filterByRange(all, range as TimeRangeKey).sort((a, b) =>
        b.startedAt.localeCompare(a.startedAt),
      );
      const weekly = aggregateWeeklyWorkouts(filtered);
      const progression = exerciseName
        ? buildExerciseProgression(filtered, exerciseName)
        : undefined;

      const payload = {
        totalWorkoutsInRange: filtered.length,
        weeklySummary: weekly.slice(-16),
        exerciseProgression: progression,
        recentWorkouts: filtered.slice(0, limit).map((w) => ({
          id: w.id,
          date: w.date,
          source: w.source,
          title: w.title,
          durationMin: w.durationMin,
          volumeKg: w.volumeKg,
          totalSets: w.totalSets,
          avgHrBpm: w.avgHrBpm,
          exercises: w.exercises.map((e) => ({
            title: e.title,
            sets: e.sets.length,
            topSet: e.sets
              .filter((s) => s.weightKg && s.reps)
              .sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0))[0] ?? null,
          })),
        })),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_nutrition_summary",
    {
      title: "Get Nutrition & Food Logs",
      description:
        "Retrieve daily calorie & macro totals (protein, carbs, fat, fiber) plus individual logged meals for a date range.",
      inputSchema: {
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        days: z.number().int().min(1).max(90).default(14),
      },
    },
    async ({ startDate, endDate, days }) => {
      let start = startDate;
      if (!start) {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() - (days - 1));
        start = d.toISOString().slice(0, 10);
      }
      const logs = await getFoodLogs({ startDate: start, endDate });
      const byDate = new Map<string, typeof logs>();
      for (const l of logs) {
        const arr = byDate.get(l.date) ?? [];
        arr.push(l);
        byDate.set(l.date, arr);
      }
      const daily = aggregateDailyNutrition(logs).map((d) => {
        const q = computeDailyNutritionQuality(d.date, byDate.get(d.date) ?? []);
        return { ...d, qualityScore: q.score, qualityTier: q.tier };
      });
      const latestDate = daily[daily.length - 1]?.date;
      const latestDayQuality = latestDate
        ? computeDailyNutritionQuality(latestDate, byDate.get(latestDate) ?? [])
        : null;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                startDate: start,
                endDate: endDate ?? null,
                daysLogged: daily.length,
                latestDayQuality,
                dailyTotals: daily,
                recentMeals: logs.slice(0, 40),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "search_food",
    {
      title: "Search Food Nutrition Database",
      description:
        "Look up verified nutrition facts (per 100g and optional gram-scaled macros) from USDA FoodData Central (lab-tested whole foods) and Open Food Facts (branded/EU packaged foods & barcodes). Call this before log_food whenever you want accurate macros instead of estimating.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(120)
          .describe("Food name (e.g. 'chicken breast raw', 'Lidl Skyr') or 8-14 digit EAN/UPC barcode."),
        grams: z
          .number()
          .positive()
          .max(5000)
          .optional()
          .describe("Optional portion weight in grams to pre-calculate scaled calories and macros."),
        source: z
          .enum(["auto", "usda", "usda_branded", "openfoodfacts"])
          .default("auto")
          .describe("'auto' queries USDA whole foods, USDA Branded (400k+ US grocery products), and Open Food Facts (EU/global packaged & barcodes)."),
        limit: z.number().int().min(1).max(10).default(5),
      },
    },
    async ({ query, grams, source, limit }) => {
      const result = await searchFoodDatabase({ query, grams, source, limit });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.registerTool(
    "log_food",
    {
      title: "Log Food to Dashboard",
      description:
        "Log a meal or food item with calories and macros (protein, carbs, fat, optional fiber) directly into the Baseline dashboard. Prefer calling search_food first to get verified USDA / Open Food Facts macros.",
      inputSchema: {
        description: z.string().min(1).max(400).describe("Meal description, e.g. '200g grilled salmon with rice and broccoli'"),
        calories: z.number().min(0).max(10000),
        proteinG: z.number().min(0).max(500),
        carbsG: z.number().min(0).max(1000),
        fatG: z.number().min(0).max(500),
        fiberG: z.number().min(0).max(200).optional(),
        mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).default("snack"),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Date (YYYY-MM-DD). Defaults to today."),
        notes: z.string().max(500).optional(),
      },
    },
    async (args) => {
      const created = await createFoodLog({
        description: args.description,
        calories: args.calories,
        proteinG: args.proteinG,
        carbsG: args.carbsG,
        fatG: args.fatG,
        fiberG: args.fiberG ?? null,
        mealType: args.mealType,
        date: args.date,
        source: "mcp",
        notes: args.notes ?? "Logged via MCP",
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "logged",
                foodLog: created,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "delete_food_log",
    {
      title: "Delete Food Log Entry",
      description: "Delete a previously logged food entry by its ID.",
      inputSchema: {
        id: z.string().min(1),
      },
    },
    async ({ id }) => {
      const deleted = await deleteFoodLog(id);
      return {
        content: [{ type: "text", text: JSON.stringify({ id, deleted }) }],
      };
    },
  );

  server.registerTool(
    "log_activity",
    {
      title: "Log Activity or Recovery Modality",
      description:
        "Log an activity or recovery session (e.g. 'sauna', 'cold_plunge', 'contrast_therapy', 'stretching', 'mobility', 'breathwork', 'meditation', 'massage', 'running', 'swimming', 'weightlifting'). Thermal and restorative recovery modalities contribute 0 strain and are tracked as personal recovery habits.",
      inputSchema: {
        activityType: z
          .string()
          .min(1)
          .max(120)
          .describe(
            `Activity catalog ID or name. Supported IDs: ${ACTIVITY_CATALOG.map((a) => a.id).join(", ")}`,
          ),
        durationMin: z.number().int().min(1).max(600).describe("Duration in minutes."),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Date (YYYY-MM-DD). Defaults to today."),
        title: z.string().max(120).optional().describe("Optional custom display title."),
        avgHrBpm: z.number().int().min(30).max(230).optional(),
        notes: z.string().max(500).optional(),
      },
    },
    async (args) => {
      const created = await createManualActivity({
        activityType: args.activityType,
        title: args.title,
        durationMin: args.durationMin,
        date: args.date,
        avgHrBpm: args.avgHrBpm ?? null,
        notes: args.notes ?? "Logged via MCP",
      });
      const profile = resolveActivityProfile(created);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "logged",
                activity: created,
                physiologicalClass: profile.physiologicalClass,
                strainMultiplier: profile.strainMultiplier,
                isRecoveryModality: profile.isRecoveryModality,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "reclassify_activity",
    {
      title: "Reclassify Synced Activity",
      description:
        "Reclassify an existing synced workout (e.g. change a Fitbit 'Other' session to 'sauna', 'cold_plunge', 'stretching', etc.) so it does not inflate Strain or ACWR. Locked against future device syncs.",
      inputSchema: {
        id: z.string().min(1).describe("Workout ID (from get_recent_workouts)."),
        activityType: z
          .string()
          .min(1)
          .max(120)
          .describe("Target catalog ID or name (e.g. 'sauna', 'cold_plunge', 'stretching')."),
        title: z.string().max(120).optional(),
      },
    },
    async ({ id, activityType, title }) => {
      const updated = await reclassifyWorkout(id, activityType, title);
      if (!updated) {
        return {
          content: [{ type: "text", text: JSON.stringify({ error: "Workout not found", id }) }],
        };
      }
      const profile = resolveActivityProfile(updated);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "reclassified",
                activity: updated,
                physiologicalClass: profile.physiologicalClass,
                strainMultiplier: profile.strainMultiplier,
                isRecoveryModality: profile.isRecoveryModality,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  return server;
}
