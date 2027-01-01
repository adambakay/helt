import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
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
import { DELETE as deleteRoutineRoute, GET as getRoutinesRoute, POST as postRoutineRoute } from "@/app/api/routines/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as appleHealthRoute } from "@/app/api/ingest/apple-health/route";
import { POST as mcpRoute } from "@/app/api/mcp/route";
import { GET as getBootstrapRoute } from "@/app/api/mobile/bootstrap/route";
import { POST as postWorkoutRoute } from "@/app/api/workouts/route";
import {
  createSessionToken,
  isAuthEnabled,
  SESSION_COOKIE_NAME,
  verifyApiKeyHeader,
  verifyBearerAuthorization,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { enrichWorkoutsWithGoogleHeartRate } from "@/lib/integrations/google-health";
import { mapHevyWorkout } from "@/lib/integrations/hevy";
import { createBaselineMcpServer } from "@/lib/mcp/server";
import { generateSeedDataset } from "@/lib/seed-data";
import {
  deduplicateWorkouts,
  deleteRoutine,
  getRoutines,
  getVitals,
  getWorkouts,
  mergeDailyVital,
  mergeWorkouts,
  saveRoutine,
  upsertWorkouts,
} from "@/lib/store";
import { middleware } from "@/middleware";
import type { Workout } from "@/types/health";

// Runs before the imports above: the store resolves its JSON path from cwd at load time.
// Keeps tests out of the developer's .data/ folder and away from any real database.
await vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  process.env.DATABASE_URL = "";
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "helt-test-")));
});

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

describe("Mobile bearer auth", () => {
  beforeEach(() => {
    vi.stubEnv("APP_PASSWORD", "correct horse");
    vi.stubEnv("MOBILE_API_KEY", "mobile-key");
    vi.stubEnv("MCP_API_KEY", "mcp-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const call = (path: string, headers: Record<string, string> = {}) =>
    middleware(new NextRequest(`http://localhost${path}`, { headers }));

  it("accepts either configured key and rejects wrong or malformed tokens", async () => {
    expect(await verifyBearerAuthorization("Bearer mobile-key")).toBe(true);
    expect(await verifyBearerAuthorization("Bearer mcp-key")).toBe(true);
    for (const header of [
      "Bearer wrong",
      "Bearer mobile-ke",
      "Bearer mobile-key2",
      "Bearer ",
      "mobile-key",
      "Basic mobile-key",
      "",
      null,
    ]) {
      expect(await verifyBearerAuthorization(header)).toBe(false);
    }
    // X-Api-Key stays limited to the machine-to-machine key
    expect(await verifyApiKeyHeader("mcp-key")).toBe(true);
    expect(await verifyApiKeyHeader("mobile-key")).toBe(false);
  });

  it("falls back to MCP_API_KEY and never authenticates with unset or blank keys", async () => {
    vi.stubEnv("MOBILE_API_KEY", undefined);
    expect(await verifyBearerAuthorization("Bearer mcp-key")).toBe(true);
    expect(await verifyBearerAuthorization("Bearer mobile-key")).toBe(false);

    for (const blank of [undefined, "", "   "]) {
      vi.stubEnv("MOBILE_API_KEY", blank);
      vi.stubEnv("MCP_API_KEY", blank);
      for (const header of ["Bearer ", "Bearer undefined", "Bearer null", "Bearer", null]) {
        expect(await verifyBearerAuthorization(header)).toBe(false);
      }
      expect(await verifyApiKeyHeader("")).toBe(false);
      expect((await call("/api/workouts", { authorization: "Bearer " })).status).toBe(401);
    }
  });

  it("guards /api routes in the middleware and leaves cookie auth unchanged", async () => {
    expect((await call("/api/workouts")).status).toBe(401);
    expect((await call("/api/workouts", { authorization: "Bearer nope" })).status).toBe(401);

    const allowed = await call("/api/workouts", { authorization: "Bearer mobile-key" });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("x-middleware-next")).toBe("1");

    // API keys open the API only, pages still need the session cookie
    const page = await call("/fitness", { authorization: "Bearer mobile-key" });
    expect(page.headers.get("location")).toContain("/login");

    const cookie = `${SESSION_COOKIE_NAME}=${await createSessionToken()}`;
    expect((await call("/fitness", { cookie })).headers.get("x-middleware-next")).toBe("1");
    expect((await call("/api/workouts", { cookie })).headers.get("x-middleware-next")).toBe("1");
    expect((await call("/api/workouts", { cookie: `${cookie}0` })).status).toBe(401);
  });

  it("protects the app when only MOBILE_API_KEY is set", async () => {
    for (const blank of [undefined, "", "   "]) {
      vi.stubEnv("APP_PASSWORD", blank);
      vi.stubEnv("MCP_API_KEY", undefined);
      expect(isAuthEnabled()).toBe(true);
      expect((await call("/api/workouts")).status).toBe(401);
      expect((await call("/api/integrations/hevy/key")).status).toBe(401);
      expect((await call("/")).headers.get("location")).toContain("/login");
      expect((await call("/api/workouts", { authorization: "Bearer mobile-key" })).status).toBe(200);

      // Without a password nobody can sign in, least of all with an empty one
      expect(await verifyPassword("")).toBe(false);
      expect(await verifySessionToken(undefined)).toBe(false);
      expect(await verifySessionToken("v1.9999999999.00")).toBe(false);
      const login = await loginRoute(
        new NextRequest("http://localhost/api/auth/login", { method: "POST", body: '{"password":""}' }),
      );
      expect(login.status).toBe(503);
      expect(login.headers.get("set-cookie")).toBeNull();
    }
    vi.stubEnv("MOBILE_API_KEY", "  ");
    expect(isAuthEnabled()).toBe(false);
  });

  it("opens only the mobile routes to API keys", async () => {
    const keys: Record<string, string>[] = [
      { authorization: "Bearer mobile-key" },
      { authorization: "Bearer mcp-key" },
      { "x-api-key": "mcp-key" },
    ];
    const cookie = `${SESSION_COOKIE_NAME}=${await createSessionToken()}`;
    for (const path of [
      "/api/mobile/bootstrap",
      "/api/routines",
      "/api/workouts",
      "/api/food",
      "/api/food/search",
      "/api/vitals",
      "/api/profile",
      "/api/status",
      "/api/sync/quick",
    ]) {
      for (const headers of keys) expect((await call(path, headers)).status, path).toBe(200);
    }
    for (const path of [
      "/api/integrations/status",
      "/api/integrations/hevy/key",
      "/api/integrations/oura/token",
      "/api/integrations/google/connect",
      "/api/sync/google",
      "/api/sync/quick/x",
      "/api/ingest/workout-file",
      "/api/foodstuff",
      "/api/mobile",
      "/api/food/../integrations/hevy/key",
      "/api/food/%2e%2e/integrations/hevy/key",
    ]) {
      for (const headers of keys) expect((await call(path, headers)).status, path).toBe(401);
      expect((await call(path, { cookie })).status, path).toBe(200);
    }
  });
});

describe("Routes with their own secret", () => {
  const SECRETS = [
    "DATABASE_URL",
    "APP_PASSWORD",
    "SESSION_SECRET",
    "MOBILE_API_KEY",
    "MCP_API_KEY",
    "APPLE_HEALTH_INGEST_KEY",
    "CRON_SECRET",
  ];
  const configure = (env: Record<string, string>) => {
    for (const name of SECRETS) vi.stubEnv(name, env[name] ?? "");
  };
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const initialize = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } },
  };
  /** Runs middleware and route like the server does, and returns the final status. */
  const hit = async (path: string, key?: string) => {
    const make = () =>
      new NextRequest(`http://localhost${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify(path === "/api/mcp" ? initialize : { data: { workouts: [], metrics: [] } }),
      });
    const route = path === "/api/mcp" ? mcpRoute : appleHealthRoute;
    const gate = await middleware(make());
    const direct = (await route(make())).status;
    // The route must hold by itself, without relying on the middleware
    if (gate.status === 401) expect(direct).toBe(401);
    return gate.status === 200 ? direct : gate.status;
  };

  it("stay open in a local demo without any secret or database", async () => {
    configure({});
    expect(await hit("/api/mcp")).toBe(200);
    expect(await hit("/api/ingest/apple-health")).toBe(200);
  });

  it("are closed while their secret is missing and anything else is configured", async () => {
    for (const name of SECRETS) {
      for (const path of ["/api/mcp", "/api/ingest/apple-health"]) {
        if (name === (path === "/api/mcp" ? "MCP_API_KEY" : "APPLE_HEALTH_INGEST_KEY")) continue;
        configure({ [name]: "configured", ...(path === "/api/mcp" ? { MCP_API_KEY: "  " } : { APPLE_HEALTH_INGEST_KEY: "  " }) });
        expect(await hit(path), `${path} with only ${name}`).toBe(401);
        expect(await hit(path, "configured"), `${path} with the value of ${name}`).toBe(401);
      }
    }
  });

  it("accept their own secret and no other", async () => {
    configure({
      APP_PASSWORD: "pw",
      MOBILE_API_KEY: "mobile-key",
      MCP_API_KEY: "mcp-key",
      APPLE_HEALTH_INGEST_KEY: "apple-key",
    });
    expect(await hit("/api/mcp", "mcp-key")).toBe(200);
    expect(await hit("/api/ingest/apple-health", "apple-key")).toBe(200);
    for (const wrong of [undefined, "mobile-key", "pw"]) {
      expect(await hit("/api/mcp", wrong)).toBe(401);
      expect(await hit("/api/ingest/apple-health", wrong)).toBe(401);
    }
    expect(await hit("/api/mcp", "apple-key")).toBe(401);
    expect(await hit("/api/ingest/apple-health", "mcp-key")).toBe(401);
  });
});

describe("Mobile API", () => {
  const jsonRequest = (path: string, body: unknown) =>
    new NextRequest(`http://localhost${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const postWorkout = (body: unknown) => postWorkoutRoute(jsonRequest("/api/workouts", body));
  const bootstrap = async (query = "") => {
    const res = await getBootstrapRoute(
      new NextRequest(`http://localhost/api/mobile/bootstrap${query}`),
    );
    return { status: res.status, body: await res.json() };
  };
  const daysAgo = (n: number) =>
    new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  it("seeds starter routines, then creates, updates and deletes", async () => {
    expect((await getRoutines()).map((r) => r.name)).toEqual(["Upper A", "Lower A", "Full Body"]);

    const created = await saveRoutine({
      name: "Push",
      exercises: [{ name: "Barbell Bench Press", targetSets: 3, targetReps: "5" }],
    });
    expect(await getRoutines()).toHaveLength(4);

    const updated = await saveRoutine({ ...created, name: "Push B", notes: "Lighter" });
    expect(updated.id).toBe(created.id);
    const afterUpdate = await getRoutines();
    expect(afterUpdate).toHaveLength(4);
    expect(afterUpdate[3]).toMatchObject({ name: "Push B", notes: "Lighter" });

    expect(await deleteRoutine(created.id)).toBe(true);
    expect(await deleteRoutine(created.id)).toBe(false);
    expect(await getRoutines()).toHaveLength(3);
  });

  it("validates routines over HTTP and accepts a fetched routine sent back", async () => {
    const { routines } = await (await getRoutinesRoute()).json();
    const res = await postRoutineRoute(jsonRequest("/api/routines", routines[0]));
    expect(res.status).toBe(201);
    expect((await res.json()).routine).toMatchObject({ id: routines[0].id, name: "Upper A" });

    const exercise = { name: "Row", targetSets: 3, targetReps: "8-12" };
    for (const bad of [
      "{not json",
      null,
      { name: "No exercises", exercises: [] },
      { name: " \u0000 ", exercises: [exercise] },
      { name: "Bad sets", exercises: [{ ...exercise, targetSets: 0 }] },
      { name: "Unknown key", exercises: [{ ...exercise, sets: 3 }] },
      { id: "../etc", name: "Bad id", exercises: [exercise] },
    ]) {
      expect((await postRoutineRoute(jsonRequest("/api/routines", bad))).status).toBe(400);
    }

    const remove = (query: string) =>
      deleteRoutineRoute(new NextRequest(`http://localhost/api/routines${query}`));
    expect((await remove("")).status).toBe(400);
    expect(await (await remove("?id=missing")).json()).toEqual({ deleted: false });
  });

  it("saves a strength workout and a live sauna that score correctly", async () => {
    const date = daysAgo(3);
    const before = (await bootstrap(`?date=${date}`)).body;

    const strengthRes = await postWorkout({
      title: "  Upper\u0000 A ",
      startedAt: `${date}T18:00:00Z`,
      endedAt: `${date}T19:00:00Z`,
      notes: "Felt strong\nLast set slow",
      exercises: [
        {
          title: "Mobile Test Press",
          sets: [
            { type: "warmup", weightKg: 40, reps: 10 },
            { weightKg: 80, reps: 5, rpe: 8 },
            { type: "failure", weightKg: 80, reps: 6, rpe: 10 },
          ],
        },
        { title: "Plank", sets: [{ durationSec: 60 }] },
      ],
    });
    expect(strengthRes.status).toBe(201);
    const { workout: lift } = (await strengthRes.json()) as { workout: Workout };
    expect(lift).toMatchObject({
      source: "helt_mobile",
      category: "strength",
      activityType: "weightlifting",
      userOverridden: true,
      title: "Upper A",
      notes: "Felt strong\nLast set slow",
      date,
      durationMin: 60,
      totalSets: 4,
      volumeKg: 1280,
    });
    expect(lift.exercises[0].sets[2]).toMatchObject({ index: 2, type: "failure", rpe: 10 });

    const afterLift = (await bootstrap(`?date=${date}`)).body;
    expect(afterLift.todayScores.strain).toBeGreaterThan(before.todayScores.strain);

    const saunaRes = await postWorkout({
      activityType: "sauna",
      startedAt: `${date}T19:10:00Z`,
      durationMin: 20,
      hrStream: Array.from({ length: 1200 }, (_, i) => ({
        min: i / 60,
        bpm: i < 600 ? 110 : 140,
      })),
      activeKcal: 90,
    });
    expect(saunaRes.status).toBe(201);
    const { workout: sauna } = (await saunaRes.json()) as { workout: Workout };
    expect(sauna).toMatchObject({
      title: "Sauna",
      category: "recovery",
      activityType: "sauna",
      avgHrBpm: 125,
      maxHrBpm: 140,
      hrZones: { z1: 10, z2: 10, z3: 0, z4: 0, z5: 0 },
      totalSets: null,
      volumeKg: null,
    });
    expect(sauna.cardioDetails!.hrSeries!.length).toBeLessThanOrEqual(72);

    // Zero-strain recovery: listed for the day, but the day score does not move
    const after = (await bootstrap(`?date=${date}`)).body;
    expect(after.todayScores.strain).toBe(afterLift.todayScores.strain);
    const strainOf = (id: string) =>
      after.todayActivities.find((a: { id: string }) => a.id === id)?.strain;
    expect(strainOf(sauna.id)).toBe(0);
    expect(strainOf(lift.id)).toBeGreaterThan(0);
  });

  it("saves live cardio with pace, splits and the local calendar day", async () => {
    const utcDay = daysAgo(5);
    const localDay = daysAgo(4);
    const res = await postWorkout({
      activityType: "running",
      // 00:30 local time in UTC+1 is still the previous day in UTC
      startedAt: `${localDay}T00:30:00+01:00`,
      durationMin: 30,
      distanceKm: 6,
      avgHrBpm: 150,
      maxHrBpm: 171,
      hrZones: { z1: 2, z2: 20, z3: 6, z4: 2, z5: 0 },
      splits: [{ durationSec: 300, paceMinPerKm: 5, avgHrBpm: 148 }],
    });
    expect(res.status).toBe(201);
    const { workout } = (await res.json()) as { workout: Workout };
    expect(workout.startedAt).toBe(`${utcDay}T23:30:00.000Z`);
    expect(workout).toMatchObject({ date: localDay, category: "cardio", avgPaceMinPerKm: 5 });
    expect(workout.cardioDetails?.splits).toEqual([
      { index: 1, durationSec: 300, paceMinPerKm: 5, avgHrBpm: 148 },
    ]);
  });

  it("derives pace and zones from the exact duration, not the stored whole minutes", async () => {
    const res = await postWorkout({
      activityType: "running",
      startedAt: `${daysAgo(6)}T05:00:00Z`,
      durationMin: 10.5,
      distanceKm: 2.004,
      hrStream: Array.from({ length: 100 }, (_, i) => ({ min: i / 10, bpm: 160 })),
    });
    const { workout } = (await res.json()) as { workout: Workout };
    expect(workout).toMatchObject({ durationMin: 11, distanceKm: 2, avgPaceMinPerKm: 5.24 });
    expect(Date.parse(workout.endedAt) - Date.parse(workout.startedAt)).toBe(10.5 * 60_000);

    const short = await postWorkout({ activityType: "running", durationMin: 1.4, distanceKm: 0.35 });
    expect((await short.json()).workout).toMatchObject({ durationMin: 1, avgPaceMinPerKm: 4 });
  });

  it("scores a past day without later workouts", async () => {
    const date = daysAgo(12);
    const lift = (day: string, weightKg: number) =>
      postWorkout({
        startedAt: `${day}T04:00:00Z`,
        durationMin: 30,
        exercises: [{ title: "Time Travel Press", sets: [{ weightKg, reps: 5 }, { weightKg, reps: 5 }, { weightKg, reps: 5 }] }],
      });
    await lift(date, 60);
    const before = (await bootstrap(`?date=${date}`)).body.todayScores;
    // A later, much higher e1RM used to make the earlier session look easy
    await lift(daysAgo(11), 200);
    expect((await bootstrap(`?date=${date}`)).body.todayScores).toEqual(before);
  });

  it("keeps measured zones when Google Health syncs, and derives only missing ones", async () => {
    const date = daysAgo(8);
    const measured = { z1: 3.25, z2: 20.5, z3: 5, z4: 1, z5: 0.25 };
    const res = await postWorkout({
      clientId: "zones-1",
      activityType: "running",
      startedAt: `${date}T03:00:00Z`,
      durationMin: 30,
      hrZones: measured,
      hrStream: Array.from({ length: 1800 }, (_, i) => ({ min: i / 60, bpm: 130 + (i % 50) })),
    });
    const { workout } = (await res.json()) as { workout: Workout };
    expect(workout.hrZones).toEqual(measured);

    const noChart = await postWorkout({
      clientId: "zones-2",
      activityType: "running",
      startedAt: `${date}T01:00:00Z`,
      durationMin: 30,
      hrZones: measured,
      avgHrBpm: 141,
      maxHrBpm: 180,
    });
    expect(noChart.status).toBe(201);
    await upsertWorkouts([
      { ...workout, id: "gz", externalId: "gz", source: "google_health", startedAt: `${date}T22:00:00.000Z`, endedAt: `${date}T22:30:00.000Z`, hrZones: null },
    ]);

    // Wrist data at a constant 100 bpm, which disagrees with what the app's sensor measured
    vi.stubGlobal("fetch", async (url: string) => {
      const start = Date.parse(decodeURIComponent(url).match(/>=\+?\s*"([^"]+)"/)![1]);
      const dataPoints = Array.from({ length: 30 }, (_, i) => ({
        heartRate: {
          beatsPerMinute: 100,
          sampleTime: { physicalTime: new Date(start + i * 60_000).toISOString() },
        },
      }));
      return new Response(JSON.stringify({ dataPoints }));
    });
    try {
      await enrichWorkoutsWithGoogleHeartRate("token");
    } finally {
      vi.unstubAllGlobals();
    }
    const byId = new Map((await getWorkouts()).map((w) => [w.id, w]));
    expect(byId.get("mob_zones-1")).toEqual(workout);
    expect(byId.get("mob_zones-2")).toMatchObject({ hrZones: measured, avgHrBpm: 141, maxHrBpm: 180 });
    expect(byId.get("mob_zones-2")!.cardioDetails!.hrSeries!.length).toBeGreaterThan(0);
    expect(byId.get("gz")!.hrZones).not.toBeNull();
  });

  it("rejects invalid workouts without storing them", async () => {
    const count = (await getWorkouts()).length;
    const startedAt = `${daysAgo(1)}T20:00:00Z`;
    const exercises = [{ title: "Squat", sets: [{ weightKg: 100, reps: 5 }] }];
    for (const bad of [
      "{not json",
      {},
      { activityType: "sauna" },
      { activityType: "quidditch", durationMin: 20 },
      { activityType: "sauna", durationMin: 20, exercises },
      { activityType: "sauna", durationMin: -5 },
      { activityType: "sauna", durationMin: 20, startedAt: "yesterday" },
      { activityType: "sauna", durationMin: 20, startedAt: "2999-01-01T00:00:00Z" },
      // Match the ISO pattern but are not real instants
      { activityType: "sauna", durationMin: 20, startedAt: `${daysAgo(1)}T20:00:00+99:99` },
      { activityType: "sauna", durationMin: 20, startedAt: `${daysAgo(1)}T20:00:00+99:99`, date: daysAgo(1) },
      { activityType: "sauna", durationMin: 20, startedAt: "yesterday", date: daysAgo(1) },
      { activityType: "sauna", startedAt, endedAt: `${daysAgo(1)}T20:30:00+99:99` },
      { activityType: "sauna", durationMin: 20, date: "2026-02-30" },
      { activityType: "sauna", durationMin: 20, startedAt, date: daysAgo(9) },
      { activityType: "running", durationMin: 20, avgHrBpm: 180, maxHrBpm: 150 },
      { activityType: "running", durationMin: 20, hrZones: { z1: 1200, z2: 0, z3: 0, z4: 0, z5: 0 } },
      { durationMin: 60, exercises: [{ title: "Squat", sets: [{ weight: 100, reps: 5 }] }] },
      { durationMin: 60, exercises: [{ title: "Squat", sets: [{ weightKg: 100 }] }] },
      { startedAt, endedAt: `${daysAgo(1)}T19:00:00Z`, exercises },
    ]) {
      const res = await postWorkout(bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect((await res.json()).error).toEqual(expect.any(String));
    }
    expect(await getWorkouts()).toHaveLength(count);
  });

  it("keeps back-to-back mobile sessions and treats a repeated clientId as a retry", async () => {
    const date = daysAgo(2);
    const count = (await getWorkouts()).length;
    const warmup = {
      clientId: "row-1",
      activityType: "rowing",
      startedAt: `${date}T18:00:00Z`,
      durationMin: 8,
    };
    const lift = {
      clientId: "lift-1",
      startedAt: `${date}T18:10:00Z`,
      durationMin: 50,
      exercises: [{ title: "Squat", sets: [{ weightKg: 100, reps: 5 }] }],
    };
    for (const body of [warmup, lift, lift]) {
      expect((await postWorkout(body)).status).toBe(201);
    }
    const stored = await getWorkouts();
    expect(stored).toHaveLength(count + 2);
    expect(stored.map((w) => w.id)).toEqual(expect.arrayContaining(["mob_row-1", "mob_lift-1"]));
  });

  const session = (overrides: Partial<Workout>): Workout => ({
    id: "x",
    externalId: "x",
    source: "helt_mobile",
    category: "strength",
    title: "Upper A",
    startedAt: "2026-12-29T18:00:00.000Z",
    endedAt: "2026-12-29T19:00:00.000Z",
    date: "2026-12-29",
    durationMin: 60,
    volumeKg: null,
    totalSets: null,
    distanceKm: null,
    avgPaceMinPerKm: null,
    avgHrBpm: null,
    maxHrBpm: null,
    activeKcal: null,
    hrZones: null,
    exercises: [],
    notes: null,
    ...overrides,
  });
  const sets = [
    {
      title: "Squat",
      sets: [{ index: 0, type: "normal" as const, weightKg: 100, reps: 5, rpe: null }],
    },
  ];

  it("merges device recordings of the same effort into the mobile session", () => {
    const mobile = session({ id: "m", externalId: "m", exercises: sets, volumeKg: 500, totalSets: 1 });
    const watch = session({ id: "w", externalId: "w", source: "apple_health", avgHrBpm: 124 });

    // Same result whichever record arrives first
    for (const merged of [
      deduplicateWorkouts([mobile], [watch]),
      deduplicateWorkouts([watch], [mobile]),
    ]) {
      expect(merged).toHaveLength(1);
      expect(merged[0]).toMatchObject({ id: "m", volumeKg: 500, avgHrBpm: 124 });
    }

    // Live HR tracked in Helt while the sets were logged in Hevy
    const liveHr = session({ id: "m", externalId: "m", avgHrBpm: 118 });
    const hevy = session({ id: "h", externalId: "h", source: "hevy", exercises: sets, volumeKg: 500, totalSets: 1 });
    for (const merged of [
      deduplicateWorkouts([liveHr], [hevy]),
      deduplicateWorkouts([hevy], [liveHr]),
    ]) {
      expect(merged).toHaveLength(1);
      expect(merged[0]).toMatchObject({ id: "m", avgHrBpm: 118, volumeKg: 500, exercises: sets });
    }

    // A short warm-up must not absorb a long watch recording that starts with it
    const shortWarmup = session({ id: "s", externalId: "s", endedAt: "2026-12-29T18:10:00.000Z" });
    expect(deduplicateWorkouts([watch], [shortWarmup])).toHaveLength(2);
  });

  const inBothOrders = (a: Workout, b: Workout) => [deduplicateWorkouts([a], [b]), deduplicateWorkouts([b], [a])];

  it("never merges a mobile session with a workout of another category", () => {
    const hevy = session({ id: "h", externalId: "h", source: "hevy", exercises: sets, volumeKg: 500, totalSets: 1, notes: "PR day" });
    for (const category of ["cardio", "recovery", "other"] as const) {
      const mobile = session({ id: "m", externalId: "m", category, title: "Run" });
      for (const rows of inBothOrders(mobile, hevy)) {
        expect(rows).toHaveLength(2);
        expect(rows.find((w) => w.id === "h")).toEqual(hevy);
      }
    }
    const run = session({ id: "r", externalId: "r", source: "apple_health", category: "cardio" });
    for (const rows of inBothOrders(session({ id: "m", externalId: "m" }), run)) expect(rows).toHaveLength(2);

    // "other" on a device means unclassified, and a walk is cardio to most devices
    const unclassified = session({ id: "g", externalId: "g", source: "google_health", category: "other", avgHrBpm: 120 });
    for (const rows of inBothOrders(session({ id: "m", externalId: "m" }), unclassified)) {
      expect(rows).toMatchObject([{ id: "m", category: "strength", avgHrBpm: 120 }]);
    }
    const walk = session({ id: "m", externalId: "m", category: "other", activityType: "walking" });
    for (const rows of inBothOrders(walk, run)) expect(rows).toMatchObject([{ id: "m" }]);
  });

  it("prefers the mobile session over a nearby workout of another kind", () => {
    const hevy = session({ id: "h", externalId: "h", source: "hevy", exercises: sets });
    const run = session({ id: "m", externalId: "m", category: "cardio" });
    const watch = session({ id: "w", externalId: "w", source: "apple_health", category: "cardio", avgHrBpm: 155 });
    const rows = deduplicateWorkouts([hevy, run], [watch]);
    expect(rows).toHaveLength(2);
    expect(rows.find((w) => w.id === "m")?.avgHrBpm).toBe(155);
    expect(rows.find((w) => w.id === "h")?.avgHrBpm).toBeNull();
  });

  it("loses no logged sets or notes", () => {
    const otherSets = [{ title: "Curl", sets: sets[0].sets }];
    const mobile = session({ id: "m", externalId: "m", exercises: otherSets, notes: "Left knee ok" });
    const hevy = session({ id: "h", externalId: "h", source: "hevy", exercises: sets, notes: "PR day" });
    for (const rows of inBothOrders(mobile, hevy)) expect(rows).toHaveLength(2); // both have sets

    const tracked = session({ id: "m", externalId: "m", notes: "Left knee ok" });
    for (const [merged, ...rest] of inBothOrders(tracked, hevy)) {
      expect(rest).toHaveLength(0);
      expect(merged).toMatchObject({ id: "m", exercises: sets });
      expect(merged.notes).toContain("Left knee ok");
      expect(merged.notes).toContain("PR day");

      // Hevy sends the absorbed workout again on every sync, also after an edit there
      expect(deduplicateWorkouts([merged], [hevy])).toEqual([merged]);
      const edited = { ...hevy, exercises: [...sets, ...otherSets], volumeKg: 1000, totalSets: 2 };
      expect(deduplicateWorkouts([merged], [edited])).toMatchObject([{ id: "m", volumeKg: 1000, totalSets: 2 }]);
      // A second Hevy workout in the same hour is a separate log
      const second = { ...hevy, id: "h2", externalId: "h2", exercises: otherSets };
      expect(deduplicateWorkouts([merged], [second])).toHaveLength(2);
      // The phone retrying its upload must not undo the merge
      expect(deduplicateWorkouts([merged], [tracked])).toMatchObject([merged]);
    }
  });

  it("absorbs every row that is left over from the same effort, also on a retry", () => {
    const mobile = session({ id: "m", externalId: "m" });
    const watch = session({ id: "w", externalId: "w", source: "apple_health", avgHrBpm: 124 });
    const wrist = session({ id: "g", externalId: "g", source: "google_health", activeKcal: 300 });
    const unrelated = session({ id: "u", externalId: "u", source: "hevy", startedAt: "2026-12-20T18:00:00.000Z", endedAt: "2026-12-20T19:00:00.000Z" });
    for (const existing of [[watch, wrist, unrelated], [mobile, watch, wrist, unrelated]]) {
      const { merged, absorbedIds } = mergeWorkouts(existing, [mobile]);
      expect(merged).toHaveLength(2);
      expect(merged[0]).toMatchObject({ id: "m", avgHrBpm: 124, activeKcal: 300 });
      expect(merged[1]).toBe(unrelated);
      expect(absorbedIds.sort()).toEqual(["g", "w"]);
    }
    // The same when the device row is the one that is sent again
    expect(mergeWorkouts([mobile, watch], [watch])).toMatchObject({ merged: [{ id: "m" }], absorbedIds: ["w"] });
  });

  it("returns the full bootstrap payload, including for a day without vitals", async () => {
    const { status, body } = await bootstrap();
    expect(status).toBe(200);
    const vitals = await getVitals();
    expect(body.latestDate).toBe(vitals[vitals.length - 1].date);
    expect(body.date).toBe(body.latestDate);
    expect(body.storageMode).toBe("local_demo");
    expect(body.userStatus.status).toBe("active");
    expect(body.todayVital.date).toBe(body.latestDate);
    expect(body.todayScores.sleepPct).toEqual(expect.any(Number));
    expect(body.todayScores.banisterTarget.recommendedStrainMax).toEqual(expect.any(Number));
    expect(body.earlyWarning).toMatchObject({
      alertLevel: expect.any(String),
      nightSignalStatus: expect.any(String),
      consecutiveElevatedRhrNights: expect.any(Number),
    });
    expect(body.earlyWarning.outliers).toHaveLength(5);
    expect(body.todayNutrition.targets.calories).toBe(body.profile.calorieTarget);
    expect(body.routines).toHaveLength(3);
    expect(body.recentWorkouts).toHaveLength(20);
    const starts = body.recentWorkouts.map((w: Workout) => w.startedAt);
    expect(starts).toEqual([...starts].sort().reverse());

    const nextDay = daysAgo(-1);
    const empty = (await bootstrap(`?date=${nextDay}`)).body;
    expect(empty).toMatchObject({ date: nextDay, latestDate: body.latestDate, todayVital: null });
    expect(empty.todayScores).toMatchObject({ sleepPct: null, recoveryPct: null, strain: null });
    expect((await bootstrap("?date=tomorrow")).status).toBe(400);
  });
});
