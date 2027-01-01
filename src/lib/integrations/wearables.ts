import crypto from "node:crypto";
import {
  getOAuthToken,
  recordSyncRun,
  saveOAuthToken,
  upsertVitals,
  upsertWorkouts,
} from "@/lib/store";
import type { DirectWearableProvider } from "@/lib/integrations/providers";
import type { DailyVital, HrZonesMinutes, OAuthTokenRecord, Workout } from "@/types/health";

export interface WearableSyncResult {
  provider: DirectWearableProvider;
  vitalsSynced: number;
  workoutsSynced: number;
  recordsSynced: number;
  error?: string;
}

type OAuthWearableProvider = "whoop" | "polar" | "withings" | "strava";

export function isOAuthWearableProvider(v: string): v is OAuthWearableProvider {
  return v === "whoop" || v === "polar" || v === "withings" || v === "strava";
}

function getBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    (process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : "http://localhost:3000")
  );
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function toClockMinutes(iso: string | null | undefined, allowNegative = false): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const mins = d.getHours() * 60 + d.getMinutes();
  if (allowNegative && mins >= 720) return mins - 1440;
  return mins;
}

function emptyVital(date: string, source: DailyVital["source"], syncedAt: string): DailyVital {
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
    source,
    syncedAt,
  };
}

function classifySportCategory(name: string): Workout["category"] {
  const lower = name.toLowerCase();
  if (
    lower.includes("strength") ||
    lower.includes("weight") ||
    lower.includes("lift") ||
    lower.includes("crossfit") ||
    lower.includes("gym")
  ) {
    return "strength";
  }
  if (
    lower.includes("run") ||
    lower.includes("ride") ||
    lower.includes("cycl") ||
    lower.includes("swim") ||
    lower.includes("row") ||
    lower.includes("hik") ||
    lower.includes("walk") ||
    lower.includes("ski") ||
    lower.includes("elliptical") ||
    lower.includes("stair") ||
    lower.includes("cardio")
  ) {
    return "cardio";
  }
  return "other";
}

/* ═══════════════════════════════════════════════════════════════
   OAuth 2.0 Helpers (WHOOP, Polar, Withings, Strava)
   ═══════════════════════════════════════════════════════════════ */

interface OAuthProviderConfig {
  clientIdEnv: string;
  clientSecretEnv: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  useBasicAuthOnToken?: boolean;
}

const OAUTH_CONFIGS: Record<OAuthWearableProvider, OAuthProviderConfig> = {
  whoop: {
    clientIdEnv: "WHOOP_CLIENT_ID",
    clientSecretEnv: "WHOOP_CLIENT_SECRET",
    authorizeUrl: "https://api.prod.whoop.com/oauth/oauth2/auth",
    tokenUrl: "https://api.prod.whoop.com/oauth/oauth2/token",
    scope: "offline read:recovery read:cycles read:sleep read:workout read:body_measurement",
  },
  polar: {
    clientIdEnv: "POLAR_CLIENT_ID",
    clientSecretEnv: "POLAR_CLIENT_SECRET",
    authorizeUrl: "https://flow.polar.com/oauth2/authorization",
    tokenUrl: "https://polarremote.com/v2/oauth2/token",
    scope: "accesslink.read_all",
    useBasicAuthOnToken: true,
  },
  withings: {
    clientIdEnv: "WITHINGS_CLIENT_ID",
    clientSecretEnv: "WITHINGS_CLIENT_SECRET",
    authorizeUrl: "https://account.withings.com/oauth2_user/authorize2",
    tokenUrl: "https://wbsapi.withings.net/v2/oauth2",
    scope: "user.metrics,user.activity,user.sleepevents",
  },
  strava: {
    clientIdEnv: "STRAVA_CLIENT_ID",
    clientSecretEnv: "STRAVA_CLIENT_SECRET",
    authorizeUrl: "https://www.strava.com/oauth/authorize",
    tokenUrl: "https://www.strava.com/oauth/token",
    scope: "read,activity:read_all",
  },
};

export function getWearableOAuthAuthUrl(
  provider: OAuthWearableProvider,
  state: string,
): string {
  const cfg = OAUTH_CONFIGS[provider];
  const clientId = process.env[cfg.clientIdEnv];
  if (!clientId) {
    throw new Error(`${cfg.clientIdEnv} is not set in environment variables.`);
  }
  const redirectUri = `${getBaseUrl()}/api/integrations/${provider}/callback`;
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: cfg.scope,
    state,
  });
  if (provider === "strava") {
    params.set("approval_prompt", "auto");
  }
  return `${cfg.authorizeUrl}?${params.toString()}`;
}

export async function exchangeWearableOAuthCode(
  provider: OAuthWearableProvider,
  code: string,
): Promise<OAuthTokenRecord> {
  const cfg = OAUTH_CONFIGS[provider];
  const clientId = process.env[cfg.clientIdEnv];
  const clientSecret = process.env[cfg.clientSecretEnv];
  if (!clientId || !clientSecret) {
    throw new Error(`${cfg.clientIdEnv} and ${cfg.clientSecretEnv} must be set.`);
  }
  const redirectUri = `${getBaseUrl()}/api/integrations/${provider}/callback`;

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (cfg.useBasicAuthOnToken) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  } else {
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);
  }
  if (provider === "withings") {
    body.set("action", "requesttoken");
  }

  const res = await fetch(cfg.tokenUrl, { method: "POST", headers, body });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(`${provider} OAuth exchange failed (${res.status}): ${JSON.stringify(json)}`);
  }

  // Withings wraps token response inside { status: 0, body: { access_token, ... } }
  const payload =
    provider === "withings" && json.body && typeof json.body === "object"
      ? (json.body as Record<string, unknown>)
      : json;

  const accessToken = String(payload.access_token ?? "");
  if (!accessToken) {
    throw new Error(`${provider} OAuth response missing access_token`);
  }
  const refreshToken = payload.refresh_token ? String(payload.refresh_token) : null;
  const expiresIn = Number(payload.expires_in ?? 0);
  const expiresAt =
    expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

  // Polar requires a one-time user registration call after OAuth
  if (provider === "polar" && payload.x_user_id) {
    await fetch("https://www.polaraccesslink.com/v3/users", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ "member-id": `helt-${payload.x_user_id}` }),
    }).catch(() => {});
  }

  const record: OAuthTokenRecord = {
    provider,
    accessToken,
    refreshToken,
    expiresAt,
    scope: payload.x_user_id ? String(payload.x_user_id) : cfg.scope,
    updatedAt: new Date().toISOString(),
  };
  await saveOAuthToken(record);
  return record;
}

async function getValidOAuthToken(provider: OAuthWearableProvider): Promise<string> {
  const token = await getOAuthToken(provider);
  if (!token?.accessToken) {
    throw new Error(`${provider} is not connected.`);
  }
  const expMs = token.expiresAt ? Date.parse(token.expiresAt) : Infinity;
  if (expMs > Date.now() + 60_000 || !token.refreshToken) {
    return token.accessToken;
  }

  const cfg = OAUTH_CONFIGS[provider];
  const clientId = process.env[cfg.clientIdEnv];
  const clientSecret = process.env[cfg.clientSecretEnv];
  if (!clientId || !clientSecret) return token.accessToken;

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: token.refreshToken,
  });
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (cfg.useBasicAuthOnToken) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  } else {
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);
  }
  if (provider === "withings") {
    body.set("action", "requesttoken");
  }

  const res = await fetch(cfg.tokenUrl, { method: "POST", headers, body });
  if (!res.ok) return token.accessToken;
  const json = (await res.json()) as Record<string, unknown>;
  const payload =
    provider === "withings" && json.body && typeof json.body === "object"
      ? (json.body as Record<string, unknown>)
      : json;
  const nextAccess = String(payload.access_token ?? "");
  if (!nextAccess) return token.accessToken;

  const expiresIn = Number(payload.expires_in ?? 0);
  await saveOAuthToken({
    provider,
    accessToken: nextAccess,
    refreshToken: payload.refresh_token ? String(payload.refresh_token) : token.refreshToken,
    expiresAt: expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : token.expiresAt,
    scope: token.scope,
    updatedAt: new Date().toISOString(),
  });
  return nextAccess;
}

/* ═══════════════════════════════════════════════════════════════
   1. OURA RING (Cloud API v2 — Personal Access Token)
   ═══════════════════════════════════════════════════════════════ */

export async function syncOura(days = 30): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const stored = await getOAuthToken("oura");
    const token = stored?.accessToken || process.env.OURA_PERSONAL_ACCESS_TOKEN?.trim();
    if (!token) throw new Error("Oura Personal Access Token not configured.");

    const startDate = isoDateDaysAgo(days);
    const endDate = isoDateDaysAgo(0);
    const qs = `start_date=${startDate}&end_date=${endDate}`;
    const headers = { Authorization: `Bearer ${token}` };

    const fetchCol = async (col: string): Promise<Record<string, unknown>[]> => {
      const r = await fetch(`https://api.ouraring.com/v2/usercollection/${col}?${qs}`, {
        headers,
      });
      if (!r.ok) return [];
      const j = (await r.json()) as { data?: Record<string, unknown>[] };
      return j.data ?? [];
    };

    const [sleeps, readiness, spo2s, activities, workoutsRaw, vo2s] = await Promise.all([
      fetchCol("sleep"),
      fetchCol("daily_readiness"),
      fetchCol("daily_spo2"),
      fetchCol("daily_activity"),
      fetchCol("workout"),
      fetchCol("vO2_max"),
    ]);

    const syncedAt = new Date().toISOString();
    const byDate = new Map<string, DailyVital>();
    const ensure = (date: string) => {
      let v = byDate.get(date);
      if (!v) {
        v = emptyVital(date, "oura", syncedAt);
        byDate.set(date, v);
      }
      return v;
    };

    const workouts: Workout[] = [];

    for (const s of sleeps) {
      const day = String(s.day ?? "");
      if (!day) continue;
      const durSec = Number(s.total_sleep_duration ?? 0);
      const isLongSleep = s.type === "long_sleep" || durSec >= 3 * 3600;
      if (isLongSleep) {
        const v = ensure(day);
        if (durSec > 0) v.sleepDurationMin = Math.round(durSec / 60);
        if (typeof s.deep_sleep_duration === "number") v.sleepDeepMin = Math.round(s.deep_sleep_duration / 60);
        if (typeof s.rem_sleep_duration === "number") v.sleepRemMin = Math.round(s.rem_sleep_duration / 60);
        if (typeof s.light_sleep_duration === "number") v.sleepLightMin = Math.round(s.light_sleep_duration / 60);
        if (typeof s.awake_time === "number") v.sleepAwakeMin = Math.round(s.awake_time / 60);
        if (typeof s.efficiency === "number") v.sleepEfficiencyPct = Math.round(s.efficiency * 10) / 10;
        if (typeof s.average_hrv === "number") v.hrvRmssdMs = Math.round(s.average_hrv * 10) / 10;
        if (typeof s.lowest_heart_rate === "number") v.restingHrBpm = Math.round(s.lowest_heart_rate);
        if (typeof s.average_breath === "number") v.respiratoryRateRpm = Math.round(s.average_breath * 10) / 10;
        v.bedtimeMinFromMidnight = toClockMinutes(s.bedtime_start as string | undefined, true);
        v.wakeMinFromMidnight = toClockMinutes(s.bedtime_end as string | undefined, false);
      } else if (durSec >= 600 && s.bedtime_start && s.bedtime_end) {
        workouts.push({
          id: `oura_nap_${crypto.randomUUID().slice(0, 10)}`,
          externalId: `oura_nap_${s.id ?? s.bedtime_start}`,
          source: "oura",
          category: "other",
          title: "Nap",
          startedAt: String(s.bedtime_start),
          endedAt: String(s.bedtime_end),
          date: day,
          durationMin: Math.round(durSec / 60),
          volumeKg: null,
          totalSets: null,
          distanceKm: null,
          avgPaceMinPerKm: null,
          avgHrBpm: typeof s.average_heart_rate === "number" ? Math.round(s.average_heart_rate) : null,
          maxHrBpm: null,
          activeKcal: null,
          hrZones: null,
          exercises: [],
          notes: "Tracked nap (Oura)",
        });
      }
    }

    for (const r of readiness) {
      const day = String(r.day ?? "");
      if (!day) continue;
      if (typeof r.temperature_deviation === "number") {
        ensure(day).skinTempDeltaC = Math.round(r.temperature_deviation * 100) / 100;
      }
    }

    for (const sp of spo2s) {
      const day = String(sp.day ?? "");
      const pct = (sp.spo2_percentage as { average?: number } | undefined)?.average;
      if (day && typeof pct === "number") {
        ensure(day).spo2Pct = Math.round(pct * 10) / 10;
      }
    }

    for (const a of activities) {
      const day = String(a.day ?? "");
      if (!day) continue;
      const v = ensure(day);
      if (typeof a.steps === "number") v.steps = Math.round(a.steps);
      if (typeof a.active_calories === "number") v.activeKcal = Math.round(a.active_calories);
    }

    for (const vo2 of vo2s) {
      const day = String(vo2.day ?? "");
      if (day && typeof vo2.vo2_max === "number") {
        ensure(day).vo2Max = Math.round(vo2.vo2_max * 10) / 10;
      }
    }

    for (const w of workoutsRaw) {
      const start = String(w.start_datetime ?? "");
      const end = String(w.end_datetime ?? "");
      const day = String(w.day ?? start.slice(0, 10));
      if (!start || !end || !day) continue;
      const durMin = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
      const label = String(w.label || w.activity || "Workout");
      const distKm = typeof w.distance === "number" && w.distance > 0 ? Math.round((w.distance / 1000) * 100) / 100 : null;
      workouts.push({
        id: `oura_${crypto.randomUUID().slice(0, 10)}`,
        externalId: `oura:${w.id ?? start}`,
        source: "oura",
        category: classifySportCategory(label),
        title: label.charAt(0).toUpperCase() + label.slice(1).replace(/_/g, " "),
        startedAt: start,
        endedAt: end,
        date: day,
        durationMin: durMin,
        volumeKg: null,
        totalSets: null,
        distanceKm: distKm,
        avgPaceMinPerKm: distKm && distKm > 0.2 ? Math.round((durMin / distKm) * 100) / 100 : null,
        avgHrBpm: null,
        maxHrBpm: null,
        activeKcal: typeof w.calories === "number" ? Math.round(w.calories) : null,
        hrZones: null,
        exercises: [],
        notes: "Synced from Oura",
      });
    }

    const vitalsList = [...byDate.values()];
    if (vitalsList.length > 0) await upsertVitals(vitalsList, { fillMissingOnly: false });
    if (workouts.length > 0) await upsertWorkouts(workouts);

    const recordsSynced = vitalsList.length + workouts.length;
    await recordSyncRun({
      provider: "oura",
      status: "success",
      recordsSynced,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "oura", vitalsSynced: vitalsList.length, workoutsSynced: workouts.length, recordsSynced };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Oura sync failed";
    await recordSyncRun({
      provider: "oura",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "oura", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

/* ═══════════════════════════════════════════════════════════════
   2. WHOOP (Developer API v1 — OAuth 2.0)
   ═══════════════════════════════════════════════════════════════ */

export async function syncWhoop(days = 30): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const token = await getValidOAuthToken("whoop");
    const startIso = new Date(Date.now() - days * 86_400_000).toISOString();
    const headers = { Authorization: `Bearer ${token}` };

    const fetchWhoop = async (path: string): Promise<Record<string, unknown>[]> => {
      const r = await fetch(
        `https://api.prod.whoop.com/developer/v1/${path}?start=${encodeURIComponent(startIso)}&limit=25`,
        { headers },
      );
      if (!r.ok) return [];
      const j = (await r.json()) as { records?: Record<string, unknown>[] };
      return j.records ?? [];
    };

    const [recoveries, sleeps, workoutsRaw] = await Promise.all([
      fetchWhoop("recovery"),
      fetchWhoop("activity/sleep"),
      fetchWhoop("activity/workout"),
    ]);

    const syncedAt = new Date().toISOString();
    const byDate = new Map<string, DailyVital>();
    const ensure = (date: string) => {
      let v = byDate.get(date);
      if (!v) {
        v = emptyVital(date, "whoop", syncedAt);
        byDate.set(date, v);
      }
      return v;
    };

    for (const r of recoveries) {
      const score = r.score as Record<string, unknown> | undefined;
      const date = String(r.created_at ?? "").slice(0, 10);
      if (!date || !score) continue;
      const v = ensure(date);
      if (typeof score.hrv_rmssd_milli === "number") v.hrvRmssdMs = Math.round(score.hrv_rmssd_milli * 10) / 10;
      if (typeof score.resting_heart_rate === "number") v.restingHrBpm = Math.round(score.resting_heart_rate);
      if (typeof score.spo2_percentage === "number") v.spo2Pct = Math.round(score.spo2_percentage * 10) / 10;
      if (typeof score.skin_temp_celsius === "number") {
        // Store relative to typical 33.5°C wrist baseline if absolute
        v.skinTempDeltaC = Math.round((score.skin_temp_celsius - 33.5) * 100) / 100;
      }
    }

    const workouts: Workout[] = [];

    for (const s of sleeps) {
      const start = String(s.start ?? "");
      const end = String(s.end ?? "");
      const date = end.slice(0, 10);
      const score = s.score as Record<string, unknown> | undefined;
      const stages = score?.stage_summary as Record<string, number> | undefined;
      if (!date || !stages) continue;

      const deepMin = Math.round((stages.total_slow_wave_sleep_time_milli ?? 0) / 60_000);
      const remMin = Math.round((stages.total_rem_sleep_time_milli ?? 0) / 60_000);
      const lightMin = Math.round((stages.total_light_sleep_time_milli ?? 0) / 60_000);
      const awakeMin = Math.round((stages.total_awake_time_milli ?? 0) / 60_000);
      const totalMin = deepMin + remMin + lightMin;

      if (s.nap) {
        if (totalMin >= 10) {
          workouts.push({
            id: `whoop_nap_${crypto.randomUUID().slice(0, 10)}`,
            externalId: `whoop_nap_${s.id ?? start}`,
            source: "whoop",
            category: "other",
            title: "Nap",
            startedAt: start,
            endedAt: end,
            date,
            durationMin: totalMin,
            volumeKg: null,
            totalSets: null,
            distanceKm: null,
            avgPaceMinPerKm: null,
            avgHrBpm: null,
            maxHrBpm: null,
            activeKcal: null,
            hrZones: null,
            exercises: [],
            notes: "Tracked nap (WHOOP)",
          });
        }
        continue;
      }

      const v = ensure(date);
      if (totalMin > 0) v.sleepDurationMin = totalMin;
      v.sleepDeepMin = deepMin;
      v.sleepRemMin = remMin;
      v.sleepLightMin = lightMin;
      v.sleepAwakeMin = awakeMin;
      if (typeof score?.sleep_efficiency_percentage === "number") {
        v.sleepEfficiencyPct = Math.round(score.sleep_efficiency_percentage * 10) / 10;
      }
      if (typeof score?.respiratory_rate === "number") {
        v.respiratoryRateRpm = Math.round(score.respiratory_rate * 10) / 10;
      }
      v.bedtimeMinFromMidnight = toClockMinutes(start, true);
      v.wakeMinFromMidnight = toClockMinutes(end, false);
    }

    for (const w of workoutsRaw) {
      const start = String(w.start ?? "");
      const end = String(w.end ?? "");
      const date = start.slice(0, 10);
      const score = w.score as Record<string, unknown> | undefined;
      if (!start || !end || !date) continue;
      const durMin = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
      const zd = score?.zone_duration as Record<string, number> | undefined;
      const hrZones: HrZonesMinutes | null = zd
        ? {
            z1: Math.round((zd.zone_one_milli ?? 0) / 60_000),
            z2: Math.round((zd.zone_two_milli ?? 0) / 60_000),
            z3: Math.round((zd.zone_three_milli ?? 0) / 60_000),
            z4: Math.round((zd.zone_four_milli ?? 0) / 60_000),
            z5: Math.round((zd.zone_five_milli ?? 0) / 60_000),
          }
        : null;
      const distKm =
        typeof score?.distance_meter === "number" && score.distance_meter > 0
          ? Math.round((score.distance_meter / 1000) * 100) / 100
          : null;
      const kcal =
        typeof score?.kilojoule === "number" ? Math.round(score.kilojoule / 4.184) : null;
      const title = `WHOOP Workout`;

      workouts.push({
        id: `whoop_${crypto.randomUUID().slice(0, 10)}`,
        externalId: `whoop:${w.id ?? start}`,
        source: "whoop",
        category: distKm ? "cardio" : "other",
        title,
        startedAt: start,
        endedAt: end,
        date,
        durationMin: durMin,
        volumeKg: null,
        totalSets: null,
        distanceKm: distKm,
        avgPaceMinPerKm: distKm && distKm > 0.2 ? Math.round((durMin / distKm) * 100) / 100 : null,
        avgHrBpm: typeof score?.average_heart_rate === "number" ? Math.round(score.average_heart_rate) : null,
        maxHrBpm: typeof score?.max_heart_rate === "number" ? Math.round(score.max_heart_rate) : null,
        activeKcal: kcal,
        hrZones,
        exercises: [],
        notes: "Synced from WHOOP",
      });
    }

    const vitalsList = [...byDate.values()];
    if (vitalsList.length > 0) await upsertVitals(vitalsList, { fillMissingOnly: false });
    if (workouts.length > 0) await upsertWorkouts(workouts);

    const recordsSynced = vitalsList.length + workouts.length;
    await recordSyncRun({
      provider: "whoop",
      status: "success",
      recordsSynced,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "whoop", vitalsSynced: vitalsList.length, workoutsSynced: workouts.length, recordsSynced };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "WHOOP sync failed";
    await recordSyncRun({
      provider: "whoop",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "whoop", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

/* ═══════════════════════════════════════════════════════════════
   3. POLAR (AccessLink v3 — OAuth 2.0)
   ═══════════════════════════════════════════════════════════════ */

export async function syncPolar(): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const token = await getValidOAuthToken("polar");
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };

    const [rechargeRes, sleepRes, exRes] = await Promise.all([
      fetch("https://www.polaraccesslink.com/v3/users/nightly-recharge", { headers }),
      fetch("https://www.polaraccesslink.com/v3/users/sleep", { headers }),
      fetch("https://www.polaraccesslink.com/v3/exercises?zones=true", { headers }),
    ]);

    const syncedAt = new Date().toISOString();
    const byDate = new Map<string, DailyVital>();
    const ensure = (date: string) => {
      let v = byDate.get(date);
      if (!v) {
        v = emptyVital(date, "polar", syncedAt);
        byDate.set(date, v);
      }
      return v;
    };

    if (rechargeRes.ok) {
      const data = (await rechargeRes.json()) as { recharges?: Record<string, unknown>[] };
      for (const r of data.recharges ?? []) {
        const date = String(r.date ?? "");
        if (!date) continue;
        const v = ensure(date);
        if (typeof r.heart_rate_variability_avg === "number") v.hrvRmssdMs = r.heart_rate_variability_avg;
        if (typeof r.heart_rate_avg === "number") v.restingHrBpm = Math.round(r.heart_rate_avg);
        if (typeof r.breathing_rate_avg === "number") v.respiratoryRateRpm = Math.round(r.breathing_rate_avg * 10) / 10;
      }
    }

    if (sleepRes.ok) {
      const data = (await sleepRes.json()) as { nights?: Record<string, unknown>[] };
      for (const n of data.nights ?? []) {
        const date = String(n.date ?? "");
        if (!date) continue;
        const v = ensure(date);
        const deep = typeof n.deep_sleep === "number" ? Math.round(n.deep_sleep / 60) : null;
        const rem = typeof n.rem_sleep === "number" ? Math.round(n.rem_sleep / 60) : null;
        const light = typeof n.light_sleep === "number" ? Math.round(n.light_sleep / 60) : null;
        const awake = typeof n.total_interruption_duration === "number" ? Math.round(n.total_interruption_duration / 60) : null;
        v.sleepDeepMin = deep;
        v.sleepRemMin = rem;
        v.sleepLightMin = light;
        v.sleepAwakeMin = awake;
        if (deep !== null || rem !== null || light !== null) {
          v.sleepDurationMin = (deep ?? 0) + (rem ?? 0) + (light ?? 0);
        }
        if (typeof n.sleep_start_time === "string") v.bedtimeMinFromMidnight = toClockMinutes(n.sleep_start_time, true);
        if (typeof n.sleep_end_time === "string") v.wakeMinFromMidnight = toClockMinutes(n.sleep_end_time, false);
        if (v.sleepDurationMin && awake !== null && v.sleepDurationMin + awake > 0) {
          v.sleepEfficiencyPct = Math.round((v.sleepDurationMin / (v.sleepDurationMin + awake)) * 1000) / 10;
        }
      }
    }

    const workouts: Workout[] = [];
    if (exRes.ok) {
      const list = (await exRes.json()) as Record<string, unknown>[];
      for (const ex of Array.isArray(list) ? list : []) {
        const start = String(ex.start_time ?? "");
        if (!start) continue;
        const durSec = parseIsoDurationSec(String(ex.duration ?? "PT0S"));
        const durMin = Math.max(1, Math.round(durSec / 60));
        const end = new Date(Date.parse(start) + durSec * 1000).toISOString();
        const hr = ex.heart_rate as { average?: number; maximum?: number } | undefined;
        const distKm =
          typeof ex.distance === "number" && ex.distance > 0
            ? Math.round((ex.distance / 1000) * 100) / 100
            : null;
        const sport = String(ex.detailed_sport_info || ex.sport || "Polar Workout");
        workouts.push({
          id: `polar_${crypto.randomUUID().slice(0, 10)}`,
          externalId: `polar:${ex.id ?? start}`,
          source: "polar",
          category: classifySportCategory(sport),
          title: sport.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()),
          startedAt: start,
          endedAt: end,
          date: start.slice(0, 10),
          durationMin: durMin,
          volumeKg: null,
          totalSets: null,
          distanceKm: distKm,
          avgPaceMinPerKm: distKm && distKm > 0.2 ? Math.round((durMin / distKm) * 100) / 100 : null,
          avgHrBpm: hr?.average ?? null,
          maxHrBpm: hr?.maximum ?? null,
          activeKcal: typeof ex.calories === "number" ? Math.round(ex.calories) : null,
          hrZones: null,
          exercises: [],
          notes: "Synced from Polar",
        });
      }
    }

    const vitalsList = [...byDate.values()];
    if (vitalsList.length > 0) await upsertVitals(vitalsList, { fillMissingOnly: false });
    if (workouts.length > 0) await upsertWorkouts(workouts);

    const recordsSynced = vitalsList.length + workouts.length;
    await recordSyncRun({
      provider: "polar",
      status: "success",
      recordsSynced,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "polar", vitalsSynced: vitalsList.length, workoutsSynced: workouts.length, recordsSynced };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Polar sync failed";
    await recordSyncRun({
      provider: "polar",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "polar", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

/* ═══════════════════════════════════════════════════════════════
   4. WITHINGS (Public API v2 — Scales, ScanWatch, Sleep Analyzer)
   ═══════════════════════════════════════════════════════════════ */

export async function syncWithings(days = 30): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const token = await getValidOAuthToken("withings");
    const startSec = Math.floor((Date.now() - days * 86_400_000) / 1000);
    const startYmd = isoDateDaysAgo(days);
    const endYmd = isoDateDaysAgo(0);
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/x-www-form-urlencoded",
    };

    const [measRes, sleepRes, actRes] = await Promise.all([
      fetch("https://wbsapi.withings.net/measure", {
        method: "POST",
        headers,
        body: new URLSearchParams({ action: "getmeas", meastypes: "1", startdate: String(startSec) }),
      }),
      fetch("https://wbsapi.withings.net/v2/sleep", {
        method: "POST",
        headers,
        body: new URLSearchParams({
          action: "getsummary",
          startdateymd: startYmd,
          enddateymd: endYmd,
        }),
      }),
      fetch("https://wbsapi.withings.net/v2/measure", {
        method: "POST",
        headers,
        body: new URLSearchParams({
          action: "getactivity",
          startdateymd: startYmd,
          enddateymd: endYmd,
        }),
      }),
    ]);

    const syncedAt = new Date().toISOString();
    const byDate = new Map<string, DailyVital>();
    const ensure = (date: string) => {
      let v = byDate.get(date);
      if (!v) {
        v = emptyVital(date, "withings", syncedAt);
        byDate.set(date, v);
      }
      return v;
    };

    if (measRes.ok) {
      const json = (await measRes.json()) as {
        body?: { measuregrps?: Array<{ date: number; measures: Array<{ type: number; value: number; unit: number }> }> };
      };
      for (const grp of json.body?.measuregrps ?? []) {
        const date = new Date(grp.date * 1000).toISOString().slice(0, 10);
        const w = grp.measures.find((m) => m.type === 1);
        if (w) {
          ensure(date).weightKg = Math.round(w.value * Math.pow(10, w.unit) * 10) / 10;
        }
      }
    }

    if (sleepRes.ok) {
      const json = (await sleepRes.json()) as {
        body?: { series?: Array<{ date: string; data?: Record<string, number> }> };
      };
      for (const s of json.body?.series ?? []) {
        if (!s.date || !s.data) continue;
        const v = ensure(s.date);
        const deep = Math.round((s.data.deepsleepduration ?? 0) / 60);
        const rem = Math.round((s.data.remsleepduration ?? 0) / 60);
        const light = Math.round((s.data.lightsleepduration ?? 0) / 60);
        const awake = Math.round((s.data.wakeupduration ?? 0) / 60);
        if (deep + rem + light > 0) {
          v.sleepDurationMin = deep + rem + light;
          v.sleepDeepMin = deep;
          v.sleepRemMin = rem;
          v.sleepLightMin = light;
          v.sleepAwakeMin = awake;
        }
        if (typeof s.data.hr_average === "number" && s.data.hr_average > 0) {
          v.restingHrBpm = Math.round(s.data.hr_average);
        }
        if (typeof s.data.rr_average === "number" && s.data.rr_average > 0) {
          v.respiratoryRateRpm = Math.round(s.data.rr_average * 10) / 10;
        }
      }
    }

    if (actRes.ok) {
      const json = (await actRes.json()) as {
        body?: { activities?: Array<{ date: string; steps?: number; calories?: number }> };
      };
      for (const a of json.body?.activities ?? []) {
        if (!a.date) continue;
        const v = ensure(a.date);
        if (typeof a.steps === "number" && a.steps > 0) v.steps = Math.round(a.steps);
        if (typeof a.calories === "number" && a.calories > 0) v.activeKcal = Math.round(a.calories);
      }
    }

    const vitalsList = [...byDate.values()];
    if (vitalsList.length > 0) await upsertVitals(vitalsList, { fillMissingOnly: true });

    await recordSyncRun({
      provider: "withings",
      status: "success",
      recordsSynced: vitalsList.length,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return {
      provider: "withings",
      vitalsSynced: vitalsList.length,
      workoutsSynced: 0,
      recordsSynced: vitalsList.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Withings sync failed";
    await recordSyncRun({
      provider: "withings",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "withings", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

/* ═══════════════════════════════════════════════════════════════
   5. STRAVA (API v3 — Universal Workout Bridge)
   ═══════════════════════════════════════════════════════════════ */

export async function syncStrava(days = 30): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const token = await getValidOAuthToken("strava");
    const afterSec = Math.floor((Date.now() - days * 86_400_000) / 1000);
    const res = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?after=${afterSec}&per_page=100`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) throw new Error(`Strava API error (${res.status})`);
    const items = (await res.json()) as Record<string, unknown>[];

    const workouts: Workout[] = [];
    for (const a of Array.isArray(items) ? items : []) {
      const start = String(a.start_date ?? "");
      if (!start) continue;
      const elapsedSec = Number(a.elapsed_time ?? a.moving_time ?? 0);
      const movingSec = Number(a.moving_time ?? elapsedSec);
      const durMin = Math.max(1, Math.round(movingSec / 60));
      const end = new Date(Date.parse(start) + Math.max(60, elapsedSec) * 1000).toISOString();
      const distKm =
        typeof a.distance === "number" && a.distance > 0
          ? Math.round((a.distance / 1000) * 100) / 100
          : null;
      const sport = String(a.sport_type || a.type || "Workout");
      const title = String(a.name || sport);

      workouts.push({
        id: `strava_${crypto.randomUUID().slice(0, 10)}`,
        externalId: `strava:${a.id ?? start}`,
        source: "strava",
        category: classifySportCategory(sport),
        title,
        startedAt: start,
        endedAt: end,
        date: start.slice(0, 10),
        durationMin: durMin,
        volumeKg: null,
        totalSets: null,
        distanceKm: distKm,
        avgPaceMinPerKm: distKm && distKm > 0.2 ? Math.round((durMin / distKm) * 100) / 100 : null,
        avgHrBpm: typeof a.average_heartrate === "number" ? Math.round(a.average_heartrate) : null,
        maxHrBpm: typeof a.max_heartrate === "number" ? Math.round(a.max_heartrate) : null,
        activeKcal:
          typeof a.kilojoules === "number"
            ? Math.round(a.kilojoules)
            : typeof a.calories === "number"
              ? Math.round(a.calories)
              : null,
        hrZones: null,
        cardioDetails: {
          elevationGainM:
            typeof a.total_elevation_gain === "number"
              ? Math.round(a.total_elevation_gain)
              : null,
          avgCadenceSpm:
            typeof a.average_cadence === "number"
              ? Math.round(a.average_cadence * (sport.toLowerCase().includes("run") ? 2 : 1))
              : null,
          avgPowerW: typeof a.average_watts === "number" ? Math.round(a.average_watts) : null,
        },
        exercises: [],
        notes: "Synced from Strava",
      });
    }

    if (workouts.length > 0) await upsertWorkouts(workouts);
    await recordSyncRun({
      provider: "strava",
      status: "success",
      recordsSynced: workouts.length,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return {
      provider: "strava",
      vitalsSynced: 0,
      workoutsSynced: workouts.length,
      recordsSynced: workouts.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Strava sync failed";
    await recordSyncRun({
      provider: "strava",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "strava", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

/* ═══════════════════════════════════════════════════════════════
   6. ULTRAHUMAN RING AIR (Partner / Personal API v1)
   ═══════════════════════════════════════════════════════════════ */

export async function syncUltrahuman(days = 14): Promise<WearableSyncResult> {
  const startedAt = new Date().toISOString();
  try {
    const stored = await getOAuthToken("ultrahuman");
    const apiKey = stored?.accessToken || process.env.ULTRAHUMAN_API_KEY?.trim();
    const email = stored?.scope || process.env.ULTRAHUMAN_EMAIL?.trim();
    if (!apiKey || !email) {
      throw new Error("Ultrahuman API key and account email are required.");
    }

    const syncedAt = new Date().toISOString();
    const vitals: DailyVital[] = [];
    const fetchDays = Math.min(days, 14);

    for (let i = 0; i < fetchDays; i++) {
      const date = isoDateDaysAgo(i);
      const res = await fetch(
        `https://partner.ultrahuman.com/api/v1/metrics?email=${encodeURIComponent(email)}&date=${date}`,
        { headers: { Authorization: apiKey } },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: { metric_data?: Array<{ type: string; object?: Record<string, unknown> }> };
      };
      const metrics = json.data?.metric_data ?? [];
      if (metrics.length === 0) continue;

      const v = emptyVital(date, "ultrahuman", syncedAt);
      for (const m of metrics) {
        const obj = m.object ?? {};
        if (m.type === "avg_sleep_hrv" && typeof obj.value === "number") {
          v.hrvRmssdMs = Math.round(obj.value * 10) / 10;
        } else if (m.type === "night_rhr" && typeof obj.avg === "number") {
          v.restingHrBpm = Math.round(obj.avg);
        } else if (m.type === "steps" && typeof obj.total === "number") {
          v.steps = Math.round(obj.total);
        } else if (m.type === "vo2_max" && typeof obj.value === "number") {
          v.vo2Max = Math.round(obj.value * 10) / 10;
        } else if (m.type === "temp" && typeof obj.last_reading === "number") {
          v.skinTempDeltaC = Math.round((obj.last_reading - 36.5) * 100) / 100;
        } else if (m.type === "sleep") {
          const totalSec = Number(obj.total_sleep ?? 0);
          if (totalSec > 0) v.sleepDurationMin = Math.round(totalSec / 60);
          if (typeof obj.deep_sleep === "number") v.sleepDeepMin = Math.round(obj.deep_sleep / 60);
          if (typeof obj.rem_sleep === "number") v.sleepRemMin = Math.round(obj.rem_sleep / 60);
          if (typeof obj.light_sleep === "number") v.sleepLightMin = Math.round(obj.light_sleep / 60);
          if (typeof obj.sleep_efficiency === "number") v.sleepEfficiencyPct = Math.round(obj.sleep_efficiency * 10) / 10;
        }
      }
      vitals.push(v);
    }

    if (vitals.length > 0) await upsertVitals(vitals, { fillMissingOnly: false });
    await recordSyncRun({
      provider: "ultrahuman",
      status: "success",
      recordsSynced: vitals.length,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return {
      provider: "ultrahuman",
      vitalsSynced: vitals.length,
      workoutsSynced: 0,
      recordsSynced: vitals.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Ultrahuman sync failed";
    await recordSyncRun({
      provider: "ultrahuman",
      status: "error",
      recordsSynced: 0,
      errorMessage: msg,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { provider: "ultrahuman", vitalsSynced: 0, workoutsSynced: 0, recordsSynced: 0, error: msg };
  }
}

export async function syncWearableProvider(
  provider: DirectWearableProvider,
  days = 30,
): Promise<WearableSyncResult> {
  switch (provider) {
    case "oura":
      return syncOura(days);
    case "whoop":
      return syncWhoop(days);
    case "polar":
      return syncPolar();
    case "withings":
      return syncWithings(days);
    case "strava":
      return syncStrava(days);
    case "ultrahuman":
      return syncUltrahuman(days);
  }
}

function parseIsoDurationSec(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?/);
  if (!m) return 0;
  return (
    Number(m[1] ?? 0) * 3600 +
    Number(m[2] ?? 0) * 60 +
    Math.round(Number(m[3] ?? 0))
  );
}
