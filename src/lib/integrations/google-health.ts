import crypto from "node:crypto";
import {
  getOAuthToken,
  getWorkouts,
  recordSyncRun,
  saveOAuthToken,
  upsertVitals,
  upsertWorkouts,
} from "@/lib/store";
import { classifyHrZone, computeZonesFromHrSeries } from "@/lib/hr-zones";
import type {
  DailyVital,
  HrZonesMinutes,
  SyncRun,
  Workout,
  WorkoutHrPoint,
} from "@/types/health";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_HEALTH_BASE = "https://health.googleapis.com/v4/users/me";

export const GOOGLE_HEALTH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.nutrition.readonly",
];

function getRedirectUri(): string {
  const base = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/api/integrations/google/callback`;
}

export function buildGoogleAuthUrl(state?: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: GOOGLE_HEALTH_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  if (state) params.set("state", state);
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string): Promise<void> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured");
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getRedirectUri(),
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${text}`);
  }

  const payload = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const existing = await getOAuthToken("google_health");
  const expiresAt = payload.expires_in
    ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
    : null;

  await saveOAuthToken({
    provider: "google_health",
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? existing?.refreshToken ?? null,
    expiresAt,
    scope: payload.scope ?? GOOGLE_HEALTH_SCOPES.join(" "),
    updatedAt: new Date().toISOString(),
  });
}

async function getValidAccessToken(): Promise<string> {
  const token = await getOAuthToken("google_health");
  if (!token) {
    throw new Error("Google Health API is not connected. Authorize in Connections first.");
  }

  const expiresMs = token.expiresAt ? new Date(token.expiresAt).getTime() : 0;
  const needsRefresh = expiresMs > 0 && expiresMs - Date.now() < 5 * 60_000;

  if (!needsRefresh) {
    return token.accessToken;
  }

  if (!token.refreshToken) {
    throw new Error("Google Health access token expired and no refresh token is stored. Please reconnect.");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required to refresh tokens.");
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: token.refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google token refresh failed (${res.status}): ${text}`);
  }

  const payload = (await res.json()) as {
    access_token: string;
    expires_in?: number;
    scope?: string;
  };

  await saveOAuthToken({
    provider: "google_health",
    accessToken: payload.access_token,
    refreshToken: token.refreshToken,
    expiresAt: payload.expires_in
      ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
      : token.expiresAt,
    scope: payload.scope ?? token.scope,
    updatedAt: new Date().toISOString(),
  });

  return payload.access_token;
}

interface GoogleDataPoint {
  date?: { year: number; month: number; day: number };
  interval?: { startTime?: string; endTime?: string };
  instant?: { time?: string };
  value?: Record<string, unknown>;
  [key: string]: unknown;
}

function extractDateKey(obj: unknown): string | null {
  if (!obj || typeof obj !== "object") return null;
  const pt = obj as Record<string, unknown>;
  for (const key of ["date", "start", "civilStartTime"] as const) {
    const dateObj = pt[key] as
      | { year?: number; month?: number; day?: number }
      | string
      | undefined;
    if (typeof dateObj === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateObj)) {
      return dateObj.slice(0, 10);
    }
    if (dateObj && typeof dateObj === "object" && dateObj.year && dateObj.month && dateObj.day) {
      const y = String(dateObj.year).padStart(4, "0");
      const m = String(dateObj.month).padStart(2, "0");
      const d = String(dateObj.day).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  const interval = pt.interval as { startTime?: string; civilStartTime?: string } | undefined;
  const instant = pt.instant as { time?: string } | undefined;
  const iso = interval?.startTime ?? interval?.civilStartTime ?? instant?.time;
  if (typeof iso === "string" && iso.length >= 10) {
    return iso.slice(0, 10);
  }
  // Google Health v4 wraps fields inside the camelCase dataType property (e.g. pt.steps.interval)
  for (const val of Object.values(pt)) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const nested = extractDateKey(val);
      if (nested) return nested;
    }
  }
  return null;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && /^-?\d+(\.\d+)?$/.test(val.trim())) {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractNumeric(obj: unknown, keys: string[]): number | null {
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    const direct = toFiniteNumber(rec[k]);
    if (direct !== null) return direct;
  }
  for (const [k, val] of Object.entries(rec)) {
    if (k === "dataSource" || k === "interval" || k === "date" || k === "instant") continue;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const nested = extractNumeric(val, keys);
      if (nested !== null) return nested;
    }
  }
  return null;
}

function extractNumericBySubstring(obj: unknown, substrings: string[]): number | null {
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) {
    const lower = k.toLowerCase();
    if (substrings.some((s) => lower.includes(s))) {
      const n = toFiniteNumber(v);
      if (n !== null) return n;
    }
  }
  for (const [k, val] of Object.entries(rec)) {
    if (k === "dataSource" || k === "interval" || k === "date" || k === "instant") continue;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const nested = extractNumericBySubstring(val, substrings);
      if (nested !== null) return nested;
    }
  }
  return null;
}

function parseUtcOffsetSeconds(offset: unknown): number {
  if (typeof offset !== "string") return 0;
  const match = /^(-?\d+)s$/.exec(offset.trim());
  return match ? Number(match[1]) : 0;
}

function toLocalMinFromMidnight(iso: string, offsetSec: number, isBedtime: boolean): number | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const local = new Date(ms + offsetSec * 1000);
  const mins = local.getUTCHours() * 60 + local.getUTCMinutes();
  // Bedtimes after 18:00 (1080 min) are represented as negative minutes from midnight (e.g. 23:00 -> -60)
  if (isBedtime && mins >= 1080) {
    return mins - 1440;
  }
  return mins;
}

function findObjectByKey(obj: unknown, targetKey: string): Record<string, unknown> | null {
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  if (rec[targetKey] && typeof rec[targetKey] === "object") {
    return rec[targetKey] as Record<string, unknown>;
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const found = findObjectByKey(val, targetKey);
      if (found) return found;
    }
  }
  return null;
}

function findArrayByKey(obj: unknown, targetKey: string): unknown[] | null {
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  if (Array.isArray(rec[targetKey])) {
    return rec[targetKey] as unknown[];
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const found = findArrayByKey(val, targetKey);
      if (found) return found;
    }
  }
  return null;
}

async function tryFetchDataType(
  accessToken: string,
  dataType: string,
  startIso: string,
  endIso: string,
): Promise<{
  supported: boolean;
  points: GoogleDataPoint[];
  status?: number;
  detail?: string;
}> {
  const startDate = startIso.slice(0, 10);
  const endDate = endIso.slice(0, 10);
  const snake = dataType.replace(/-/g, "_");

  const filters = [
    `${snake}.date >= "${startDate}"`,
    `${snake}.interval.start_time >= "${startIso}"`,
    `${snake}.sample_time >= "${startIso}"`,
    `${snake}.instant.time >= "${startIso}"`,
    null,
  ];

  let lastStatus = 0;
  const tried: string[] = [];

  const pageSize = dataType === "exercise" ? 25 : 250;

  for (const filter of filters) {
    const qs = filter
      ? `pageSize=${pageSize}&filter=${encodeURIComponent(filter)}`
      : `pageSize=${pageSize}`;
    const url = `${GOOGLE_HEALTH_BASE}/dataTypes/${encodeURIComponent(dataType)}/dataPoints?${qs}`;

    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    lastStatus = res.status;

    if (res.ok) {
      const body = (await res.json()) as {
        dataPoints?: GoogleDataPoint[];
        nextPageToken?: string;
      };
      const rawPoints: GoogleDataPoint[] = [...(body.dataPoints ?? [])];
      let nextPageToken = body.nextPageToken;
      let pages = 1;
      const maxPages = dataType === "steps" || dataType === "active-zone-minutes" ? 25 : 8;

      while (nextPageToken && pages < maxPages) {
        const nextUrl = `${url}&pageToken=${encodeURIComponent(nextPageToken)}`;
        const nextRes = await fetch(nextUrl, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json",
          },
        });
        if (!nextRes.ok) break;
        const nextBody = (await nextRes.json()) as {
          dataPoints?: GoogleDataPoint[];
          nextPageToken?: string;
        };
        if (nextBody.dataPoints?.length) {
          rawPoints.push(...nextBody.dataPoints);
        }
        nextPageToken = nextBody.nextPageToken;
        pages += 1;
      }

      const points = rawPoints.filter((pt) => {
        const d = extractDateKey(pt);
        return !d || (d >= startDate && d <= endDate);
      });
      return {
        supported: true,
        points,
        status: res.status,
        detail: `filter=${filter ?? "none"}, pages=${pages}, raw=${rawPoints.length}, filtered=${points.length}${rawPoints[0] ? `, sample=${JSON.stringify(rawPoints[0]).slice(0, 200)}` : ""}`,
      };
    }

    const text = await res.text();
    const shortMsg = text.replace(/\s+/g, " ").slice(0, 140);
    tried.push(`${filter ?? "none"}=>${res.status}:${shortMsg}`);

    if (res.status === 401) {
      throw new Error(`Google Health API auth error (401): ${text}`);
    }

    if (res.status === 403 || res.status === 404) {
      return { supported: false, points: [], status: res.status, detail: tried.join(" | ") };
    }

    if (res.status === 400) {
      if (text.includes("INVALID_PARENT_DATA_TYPE_COLLECTION")) {
        return { supported: false, points: [], status: res.status, detail: tried.join(" | ") };
      }
      continue;
    }

    return { supported: false, points: [], status: res.status, detail: tried.join(" | ") };
  }

  return { supported: true, points: [], status: lastStatus, detail: tried.join(" | ") };
}

function isoToCivilDateTime(iso: string): { date: { year: number; month: number; day: number } } {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { date: { year: y, month: m, day: d } };
}

/**
 * Fetches reconciled calendar-day rollups via Google Health v4 `:dailyRollUp`.
 * Automatically deduplicates wearable + phone sources and avoids 1-minute raw pagination caps.
 */
async function tryFetchDailyRollup(
  accessToken: string,
  dataType: string,
  startIso: string,
  endIso: string,
): Promise<{
  supported: boolean;
  points: GoogleDataPoint[];
  status?: number;
  detail?: string;
}> {
  const endMs = Date.parse(endIso);
  const maxWindowMs = 88 * 86_400_000;
  const clampedStartIso = new Date(Math.max(Date.parse(startIso), endMs - maxWindowMs)).toISOString();
  const endPlusOne = new Date(endMs + 86_400_000).toISOString();
  const url = `${GOOGLE_HEALTH_BASE}/dataTypes/${encodeURIComponent(dataType)}/dataPoints:dailyRollUp`;
  const allPoints: GoogleDataPoint[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  while (pages < 10) {
    const payload: Record<string, unknown> = {
      range: {
        start: isoToCivilDateTime(clampedStartIso),
        end: isoToCivilDateTime(endPlusOne),
      },
      windowSizeDays: 1,
    };
    if (pageToken) payload.pageToken = pageToken;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 401) {
      const text = await res.text();
      throw new Error(`Google Health API auth error (401): ${text}`);
    }

    if (!res.ok) {
      const text = await res.text();
      return {
        supported: false,
        points: [],
        status: res.status,
        detail: `dailyRollUp=>${res.status}:${text.replace(/\s+/g, " ").slice(0, 140)}`,
      };
    }

    const body = (await res.json()) as {
      rollupDataPoints?: GoogleDataPoint[];
      dataPoints?: GoogleDataPoint[];
      nextPageToken?: string;
    };
    const batch = body.rollupDataPoints ?? body.dataPoints ?? [];
    allPoints.push(...batch);
    pages += 1;
    if (!body.nextPageToken || batch.length === 0) break;
    pageToken = body.nextPageToken;
  }

  return {
    supported: true,
    points: allPoints,
    status: 200,
    detail: `dailyRollUp pages=${pages}, count=${allPoints.length}${allPoints[0] ? `, sample=${JSON.stringify(allPoints[0]).slice(0, 200)}` : ""}`,
  };
}

async function fetchDailyRollupOrRaw(
  accessToken: string,
  dataType: string,
  startIso: string,
  endIso: string,
): Promise<{ slug: string; points: GoogleDataPoint[]; status?: number; detail?: string }> {
  const rollup = await tryFetchDailyRollup(accessToken, dataType, startIso, endIso);
  if (rollup.supported && rollup.points.length > 0) {
    return {
      slug: `${dataType}:dailyRollUp`,
      points: rollup.points,
      status: rollup.status,
      detail: rollup.detail,
    };
  }
  const raw = await fetchFirstSupportedDataType(accessToken, [dataType], startIso, endIso);
  return {
    ...raw,
    detail: `${rollup.detail ?? "no-rollup"} | fallback: ${raw.detail ?? ""}`,
  };
}

async function fetchFirstSupportedDataType(
  accessToken: string,
  candidates: string[],
  startIso: string,
  endIso: string,
): Promise<{ slug: string; points: GoogleDataPoint[]; status?: number; detail?: string }> {
  let last: { slug: string; status?: number; detail?: string } = { slug: candidates[0] };
  for (const slug of candidates) {
    const res = await tryFetchDataType(accessToken, slug, startIso, endIso);
    last = { slug, status: res.status, detail: res.detail };
    if (res.supported) return { slug, points: res.points, status: res.status, detail: res.detail };
  }
  return { ...last, points: [] };
}

export async function syncGoogleHealth(
  days = 30,
): Promise<SyncRun & { diagnostics?: Record<string, unknown> }> {
  const startedAt = new Date().toISOString();
  try {
    const accessToken = await getValidAccessToken();
    const end = new Date();
    const start = new Date(end.getTime() - days * 86_400_000);
    const startIso = start.toISOString();
    const endIso = end.toISOString();

    const [
      hrvRes,
      rhrRes,
      sleepRes,
      spo2Res,
      respRes,
      tempRes,
      stepRes,
      azmRes,
      vo2Res,
      exerciseRes,
    ] = await Promise.all([
      fetchFirstSupportedDataType(
        accessToken,
        ["daily-heart-rate-variability", "heart-rate-variability"],
        startIso,
        endIso,
      ),
      fetchFirstSupportedDataType(
        accessToken,
        ["daily-resting-heart-rate", "resting-heart-rate"],
        startIso,
        endIso,
      ),
      fetchFirstSupportedDataType(accessToken, ["sleep"], startIso, endIso),
      fetchFirstSupportedDataType(
        accessToken,
        ["daily-oxygen-saturation", "oxygen-saturation"],
        startIso,
        endIso,
      ),
      fetchFirstSupportedDataType(
        accessToken,
        ["daily-respiratory-rate", "respiratory-rate-sleep-summary"],
        startIso,
        endIso,
      ),
      fetchFirstSupportedDataType(
        accessToken,
        ["daily-sleep-temperature-derivations", "skin-temperature"],
        startIso,
        endIso,
      ),
      fetchDailyRollupOrRaw(accessToken, "steps", startIso, endIso),
      fetchDailyRollupOrRaw(accessToken, "active-zone-minutes", startIso, endIso),
      fetchFirstSupportedDataType(accessToken, ["daily-vo2-max", "vo2-max"], startIso, endIso),
      fetchFirstSupportedDataType(accessToken, ["exercise"], startIso, endIso),
    ]);

    const hrvPts = hrvRes.points;
    const rhrPts = rhrRes.points;
    const sleepPts = sleepRes.points;
    const spo2Pts = spo2Res.points;
    const respPts = respRes.points;
    const tempPts = tempRes.points;
    const stepPts = stepRes.points;
    const azmPts = azmRes.points;
    const vo2Pts = vo2Res.points;
    const exercisePts = exerciseRes.points;

    const diagnostics = {
      hrv: { slug: hrvRes.slug, status: hrvRes.status, detail: hrvRes.detail },
      rhr: { slug: rhrRes.slug, status: rhrRes.status, detail: rhrRes.detail },
      sleep: { slug: sleepRes.slug, status: sleepRes.status, detail: sleepRes.detail },
      spo2: { slug: spo2Res.slug, status: spo2Res.status, detail: spo2Res.detail },
      resp: { slug: respRes.slug, status: respRes.status, detail: respRes.detail },
      temp: { slug: tempRes.slug, status: tempRes.status, detail: tempRes.detail },
      steps: { slug: stepRes.slug, status: stepRes.status, detail: stepRes.detail },
      azm: { slug: azmRes.slug, status: azmRes.status, detail: azmRes.detail },
      vo2: { slug: vo2Res.slug, status: vo2Res.status, detail: vo2Res.detail },
      exercise: { slug: exerciseRes.slug, status: exerciseRes.status, detail: exerciseRes.detail },
    };

    const byDate = new Map<string, DailyVital>();
    const ensureDay = (date: string): DailyVital => {
      const existing = byDate.get(date);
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
        source: "google_health",
        syncedAt: new Date().toISOString(),
      };
      byDate.set(date, blank);
      return blank;
    };

    for (const pt of hrvPts) {
      const d = extractDateKey(pt);
      const v =
        extractNumeric(pt, [
          "averageRootMeanSquareOfSuccessiveDifferencesMilliseconds",
          "rootMeanSquareOfSuccessiveDifferencesMilliseconds",
          "averageRmssdMilliseconds",
          "dailyRmssd",
          "rmssdMilliseconds",
          "rmssd",
          "milliseconds",
          "value",
        ]) ?? extractNumericBySubstring(pt, ["rmssd", "rootmeansquare"]);
      if (d && v !== null) ensureDay(d).hrvRmssdMs = Math.round(v * 10) / 10;
    }
    for (const pt of rhrPts) {
      const d = extractDateKey(pt);
      const v = extractNumeric(pt, ["beatsPerMinute", "bpm", "value"]);
      if (d && v !== null) ensureDay(d).restingHrBpm = Math.round(v * 10) / 10;
    }
    // Group sleep segments by local wake date: longest/main -> DailyVital, secondary/daytime -> Nap activity
    interface ParsedSleepSeg {
      pt: GoogleDataPoint;
      date: string;
      startIso: string | null;
      endIso: string | null;
      startOff: number;
      endOff: number;
      mins: number;
      isMain: boolean;
    }

    const sleepByDate = new Map<string, ParsedSleepSeg[]>();
    for (const pt of sleepPts) {
      const interval = findObjectByKey(pt, "interval");
      const startIso = typeof interval?.startTime === "string" ? interval.startTime : null;
      const endIso = typeof interval?.endTime === "string" ? interval.endTime : null;
      const startOff = parseUtcOffsetSeconds(interval?.startUtcOffset);
      const endOff = parseUtcOffsetSeconds(interval?.endUtcOffset ?? interval?.startUtcOffset);

      let d: string | null = null;
      if (endIso) {
        const endMs = Date.parse(endIso);
        if (!Number.isNaN(endMs)) {
          d = new Date(endMs + endOff * 1000).toISOString().slice(0, 10);
        }
      }
      if (!d) d = extractDateKey(pt);
      if (!d) continue;

      let mins = extractNumeric(pt, ["minutesAsleep", "durationMinutes", "totalMinutes"]);
      if (mins === null && startIso && endIso) {
        const sMs = Date.parse(startIso);
        const eMs = Date.parse(endIso);
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          mins = (eMs - sMs) / 60_000;
        }
      }
      if (mins === null || mins <= 0) continue;

      const sleepObj = findObjectByKey(pt, "sleep");
      const isMain =
        sleepObj?.isMainSleep === true ||
        (pt as Record<string, unknown>).isMainSleep === true;

      const list = sleepByDate.get(d) ?? [];
      list.push({ pt, date: d, startIso, endIso, startOff, endOff, mins, isMain });
      sleepByDate.set(d, list);
    }

    const napWorkouts: Workout[] = [];

    for (const [d, segs] of sleepByDate.entries()) {
      // Pick main sleep: explicit isMainSleep first, otherwise longest segment
      const sortedSegs = [...segs].sort((a, b) => {
        if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
        return b.mins - a.mins;
      });
      const mainSeg = sortedSegs[0];
      const napSegs = sortedSegs.slice(1);

      const day = ensureDay(d);
      day.sleepDurationMin = Math.round(mainSeg.mins);
      if (mainSeg.startIso) {
        day.bedtimeMinFromMidnight = toLocalMinFromMidnight(
          mainSeg.startIso,
          mainSeg.startOff,
          true,
        );
      }
      if (mainSeg.endIso) {
        day.wakeMinFromMidnight = toLocalMinFromMidnight(
          mainSeg.endIso,
          mainSeg.endOff,
          false,
        );
      }

      const stagesSummary = findArrayByKey(mainSeg.pt, "stagesSummary");
      if (stagesSummary) {
        for (const item of stagesSummary) {
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          const type = String(rec.type ?? rec.stage ?? "").toUpperCase();
          const m = toFiniteNumber(rec.minutes ?? rec.durationMinutes);
          if (m === null) continue;
          if (type.includes("DEEP")) day.sleepDeepMin = Math.round(m);
          else if (type.includes("REM")) day.sleepRemMin = Math.round(m);
          else if (type.includes("LIGHT")) day.sleepLightMin = Math.round(m);
          else if (type.includes("AWAKE") || type.includes("WAKE")) {
            day.sleepAwakeMin = Math.round(m);
          }
        }
      } else {
        const deep = extractNumeric(mainSeg.pt, ["deepMinutes", "deep"]);
        const rem = extractNumeric(mainSeg.pt, ["remMinutes", "rem"]);
        const light = extractNumeric(mainSeg.pt, ["lightMinutes", "light"]);
        const awake = extractNumeric(mainSeg.pt, ["awakeMinutes", "wake"]);
        if (deep !== null) day.sleepDeepMin = Math.round(deep);
        if (rem !== null) day.sleepRemMin = Math.round(rem);
        if (light !== null) day.sleepLightMin = Math.round(light);
        if (awake !== null) day.sleepAwakeMin = Math.round(awake);
      }

      if (
        day.sleepDurationMin !== null &&
        day.sleepAwakeMin !== null &&
        day.sleepDurationMin + day.sleepAwakeMin > 0
      ) {
        day.sleepEfficiencyPct =
          Math.round(
            (day.sleepDurationMin / (day.sleepDurationMin + day.sleepAwakeMin)) * 1000,
          ) / 10;
      }

      // Record secondary sleep segments (>= 10 min) as daytime Nap activities
      for (const nap of napSegs) {
        if (nap.mins < 10 || !nap.startIso || !nap.endIso) continue;
        const rawName = typeof nap.pt.name === "string" ? nap.pt.name : `${d}_${nap.startIso}`;
        const externalId = `google_nap_${rawName.split("/").pop() ?? nap.startIso}`;
        napWorkouts.push({
          id: `wk_${crypto.createHash("sha256").update(externalId).digest("hex").slice(0, 12)}`,
          externalId,
          source: "google_health",
          category: "other",
          title: "Nap",
          startedAt: nap.startIso,
          endedAt: nap.endIso,
          date: d,
          durationMin: Math.round(nap.mins),
          volumeKg: null,
          totalSets: null,
          distanceKm: null,
          avgPaceMinPerKm: null,
          avgHrBpm: null,
          maxHrBpm: null,
          activeKcal: null,
          hrZones: null,
          cardioDetails: null,
          exercises: [],
          notes: "Tracked nap",
        });
      }
    }
    for (const pt of spo2Pts) {
      const d = extractDateKey(pt);
      const v = extractNumeric(pt, ["percentage", "avg", "averagePercentage", "value"]);
      if (d && v !== null) ensureDay(d).spo2Pct = Math.round(v * 10) / 10;
    }
    for (const pt of respPts) {
      const d = extractDateKey(pt);
      const v = extractNumeric(pt, [
        "breathsPerMinute",
        "fullSleepBreathsPerMinute",
        "rate",
        "value",
      ]);
      if (d && v !== null) ensureDay(d).respiratoryRateRpm = Math.round(v * 10) / 10;
    }
    for (const pt of tempPts) {
      const d = extractDateKey(pt);
      if (!d) continue;
      const nightly = extractNumeric(pt, ["nightlyTemperatureCelsius"]);
      const baseline = extractNumeric(pt, ["baselineTemperatureCelsius"]);
      const directDelta =
        nightly !== null && baseline !== null
          ? nightly - baseline
          : extractNumeric(pt, [
              "nightlyRelativeCelsius",
              "relativeNightlyTemperatureCelsius",
              "relativeTemperatureCelsius",
              "deltaCelsius",
              "value",
            ]);
      if (directDelta !== null) {
        ensureDay(d).skinTempDeltaC = Math.round(directDelta * 100) / 100;
      }
    }
    const isStepsRollup = stepRes.slug.endsWith(":dailyRollUp");
    for (const pt of stepPts) {
      const d = extractDateKey(pt);
      const v = extractNumeric(pt, ["countSum", "sum", "count", "steps", "value"]);
      if (d && v !== null) {
        const day = ensureDay(d);
        day.steps = isStepsRollup ? Math.round(v) : (day.steps ?? 0) + Math.round(v);
      }
    }
    const isAzmRollup = azmRes.slug.endsWith(":dailyRollUp");
    for (const pt of azmPts) {
      const d = extractDateKey(pt);
      const v = extractNumeric(pt, [
        "activeZoneMinutesSum",
        "minutesSum",
        "sum",
        "activeZoneMinutes",
        "minutes",
        "value",
      ]);
      if (d && v !== null) {
        const day = ensureDay(d);
        day.activeZoneMin = isAzmRollup
          ? Math.round(v)
          : (day.activeZoneMin ?? 0) + Math.round(v);
      }
    }
    for (const pt of vo2Pts) {
      const d = extractDateKey(pt);
      const v =
        extractNumeric(pt, [
          "vo2Max",
          "millilitersPerKilogramPerMinute",
          "averageVo2Max",
          "value",
          "score",
        ]) ?? extractNumericBySubstring(pt, ["vo2", "milliliters"]);
      if (d && v !== null && v >= 15 && v <= 95) {
        ensureDay(d).vo2Max = Math.round(v * 10) / 10;
      }
    }

    const googleWorkouts: Workout[] = [...napWorkouts];
    for (const pt of exercisePts) {
      const parsed = parseGoogleExercise(pt);
      if (parsed) googleWorkouts.push(parsed);
    }
    if (googleWorkouts.length > 0) {
      await upsertWorkouts(googleWorkouts);
    }

    const records = [...byDate.values()];
    const count = await upsertVitals(records);

    const hrEnrich = await enrichWorkoutsWithGoogleHeartRate(accessToken);
    const fullDiagnostics = {
      ...diagnostics,
      workoutHeartRate: {
        slug: "heart-rate",
        status: hrEnrich.status,
        detail: hrEnrich.detail,
      },
    };

    const run = await recordSyncRun({
      provider: "google_health",
      status: "success",
      recordsSynced: count,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return { ...run, diagnostics: fullDiagnostics };
  } catch (err) {
    return await recordSyncRun({
      provider: "google_health",
      status: "error",
      recordsSynced: 0,
      errorMessage: err instanceof Error ? err.message : String(err),
      startedAt,
      finishedAt: new Date().toISOString(),
    });
  }
}

interface HeartRateSample {
  timeMs: number;
  bpm: number;
}

function extractHeartRateSample(pt: GoogleDataPoint): HeartRateSample | null {
  const bpm = extractNumeric(pt, ["beatsPerMinute", "bpm", "heartRate", "value"]);
  if (bpm === null || bpm < 30 || bpm > 240) return null;

  const sampleTime = findObjectByKey(pt, "sampleTime");
  const instant = findObjectByKey(pt, "instant");
  const interval = findObjectByKey(pt, "interval");
  const iso =
    (typeof sampleTime?.physicalTime === "string" && sampleTime.physicalTime) ||
    (typeof instant?.time === "string" && instant.time) ||
    (typeof interval?.startTime === "string" && interval.startTime) ||
    null;

  const timeMs = iso ? Date.parse(iso) : Number.NaN;
  return {
    timeMs: Number.isNaN(timeMs) ? 0 : timeMs,
    bpm,
  };
}

function downsampleHrSeries(
  samples: HeartRateSample[],
  startedAt: string,
  durationMin: number,
  targetPoints = 72,
): WorkoutHrPoint[] {
  const sorted = [...samples].sort((a, b) => a.timeMs - b.timeMs);
  if (sorted.length === 0) return [];
  const startMs = Date.parse(startedAt);
  const hasTimes = !Number.isNaN(startMs) && sorted[0].timeMs > 0;
  const step = Math.max(1, Math.ceil(sorted.length / targetPoints));
  const result: WorkoutHrPoint[] = [];

  for (let i = 0; i < sorted.length; i += step) {
    const slice = sorted.slice(i, i + step);
    const avgBpm = Math.round(slice.reduce((a, b) => a + b.bpm, 0) / slice.length);
    const mid = slice[Math.floor(slice.length / 2)];
    const min = hasTimes
      ? Math.max(0, Math.round(((mid.timeMs - startMs) / 60_000) * 10) / 10)
      : Math.round(((i / Math.max(1, sorted.length - 1)) * durationMin) * 10) / 10;
    result.push({ min, bpm: avgBpm });
  }
  return result;
}

function computeZonesFromSamples(
  samples: HeartRateSample[],
  durationMin: number,
): HrZonesMinutes {
  const sorted = [...samples].sort((a, b) => a.timeMs - b.timeMs);
  const buckets = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };

  const addToZone = (bpm: number, mins: number) => {
    buckets[classifyHrZone(bpm)] += mins;
  };

  const hasValidTimestamps = sorted.length > 1 && sorted[0].timeMs > 0 && sorted[sorted.length - 1].timeMs > sorted[0].timeMs;

  if (hasValidTimestamps) {
    for (let i = 0; i < sorted.length; i++) {
      const next = sorted[i + 1];
      const rawDeltaMin = next ? (next.timeMs - sorted[i].timeMs) / 60_000 : 0.05;
      // Cap single-sample interval at 2 minutes to avoid inflating gaps; allow 0 for duplicate timestamps
      const deltaMin = Math.max(0, Math.min(2, rawDeltaMin));
      if (deltaMin > 0) addToZone(sorted[i].bpm, deltaMin);
    }
  } else {
    const perSample = durationMin / Math.max(1, sorted.length);
    for (const s of sorted) {
      addToZone(s.bpm, perSample);
    }
  }

  return {
    z1: Math.round(buckets.z1),
    z2: Math.round(buckets.z2),
    z3: Math.round(buckets.z3),
    z4: Math.round(buckets.z4),
    z5: Math.round(buckets.z5),
  };
}

async function fetchWorkoutHeartRateSamples(
  accessToken: string,
  startedAt: string,
  endedAt: string,
): Promise<{ samples: HeartRateSample[]; status: number; sampleJson?: string; errorText?: string }> {
  const startIso = new Date(startedAt).toISOString();
  const endIso = new Date(endedAt).toISOString();
  const filter = `heart_rate.sample_time.physical_time >= "${startIso}" AND heart_rate.sample_time.physical_time < "${endIso}"`;

  const samples: HeartRateSample[] = [];
  let pageToken: string | undefined;
  let lastStatus = 200;
  let firstRawSample: string | undefined;

  for (let page = 0; page < 6; page++) {
    const params = new URLSearchParams({
      pageSize: "1000",
      filter,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const url = `${GOOGLE_HEALTH_BASE}/dataTypes/heart-rate/dataPoints?${params.toString()}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    lastStatus = res.status;

    if (!res.ok) {
      const text = await res.text();
      return { samples: [], status: res.status, errorText: text.slice(0, 240) };
    }

    const body = (await res.json()) as {
      dataPoints?: GoogleDataPoint[];
      nextPageToken?: string;
    };
    const pts = body.dataPoints ?? [];
    if (!firstRawSample && pts.length > 0) {
      firstRawSample = JSON.stringify(pts[0]).slice(0, 200);
    }
    for (const pt of pts) {
      const parsed = extractHeartRateSample(pt);
      if (parsed) samples.push(parsed);
    }

    if (!body.nextPageToken || pts.length === 0) break;
    pageToken = body.nextPageToken;
  }

  return { samples, status: lastStatus, sampleJson: firstRawSample };
}

/** Zone minutes that came with the workout, unless they add up to more than its duration. */
function hasTrustedZones(w: Workout): boolean {
  if (!w.hrZones) return false;
  if (w.source === "helt_mobile") return true; // validated on upload
  const { z1, z2, z3, z4, z5 } = w.hrZones;
  return z1 + z2 + z3 + z4 + z5 <= w.durationMin + 5;
}

export async function enrichWorkoutsWithGoogleHeartRate(
  providedToken?: string,
): Promise<{ enriched: number; checked: number; status: number; detail: string }> {
  let accessToken = providedToken;
  if (!accessToken) {
    try {
      accessToken = await getValidAccessToken();
    } catch {
      return { enriched: 0, checked: 0, status: 0, detail: "not connected" };
    }
  }

  const allWorkouts = await getWorkouts();
  const updated: Workout[] = [];

  // Derive zones from the stored chart only when none were measured (0 API calls). The chart is
  // downsampled, so recalculating would replace measured zone minutes with a rougher estimate.
  for (const w of allWorkouts) {
    const series = w.cardioDetails?.hrSeries;
    if (!w.hrZones && series && series.length > 0) {
      updated.push({ ...w, hrZones: computeZonesFromHrSeries(series, w.durationMin) });
    }
  }

  const candidates = allWorkouts
    .filter((w) => {
      if (w.avgHrBpm === null || w.hrZones === null) return true;
      if (!w.cardioDetails?.hrSeries || w.cardioDetails.hrSeries.length === 0) return true;
      return !hasTrustedZones(w);
    })
    .slice(0, 30);

  if (candidates.length === 0 && updated.length === 0) {
    return { enriched: 0, checked: 0, status: 200, detail: "no workouts missing HR" };
  }

  let lastStatus = 200;
  let lastSample = "";
  let lastError = "";
  let totalSamples = 0;

  for (const w of candidates) {
    const res = await fetchWorkoutHeartRateSamples(accessToken, w.startedAt, w.endedAt);
    lastStatus = res.status;
    if (res.errorText) lastError = res.errorText;
    if (res.sampleJson && !lastSample) lastSample = res.sampleJson;

    if (res.samples.length === 0) continue;
    totalSamples += res.samples.length;

    const sum = res.samples.reduce((acc, s) => acc + s.bpm, 0);
    const avgHrBpm = Math.round(sum / res.samples.length);
    const maxHrBpm = Math.round(Math.max(...res.samples.map((s) => s.bpm)));
    const hrZones = computeZonesFromSamples(res.samples, w.durationMin);
    const hrSeries = downsampleHrSeries(res.samples, w.startedAt, w.durationMin);

    // Heart rate measured by the Helt app's own sensor outranks the wrist data from Google
    const measured = w.source === "helt_mobile";
    updated.push({
      ...w,
      avgHrBpm: measured ? (w.avgHrBpm ?? avgHrBpm) : avgHrBpm,
      maxHrBpm: measured ? (w.maxHrBpm ?? maxHrBpm) : maxHrBpm,
      hrZones: hasTrustedZones(w) ? w.hrZones : hrZones,
      cardioDetails: {
        ...(w.cardioDetails ?? {}),
        hrSeries,
      },
    });
  }

  if (updated.length > 0) {
    await upsertWorkouts(updated);
  }

  return {
    enriched: updated.length,
    checked: candidates.length,
    status: lastStatus,
    detail: `checked=${candidates.length}, enriched=${updated.length}, samples=${totalSamples}${lastSample ? `, sample=${lastSample}` : ""}${lastError ? `, err=${lastError}` : ""}`,
  };
}

function formatGoogleExerciseTitle(rawType: string): string {
  const cleaned = rawType
    .replace(/^EXERCISE_TYPE_/, "")
    .replace(/_/g, " ")
    .toLowerCase()
    .trim();
  if (!cleaned) return "Fitbit Workout";
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseGoogleExercise(pt: GoogleDataPoint): Workout | null {
  const interval = findObjectByKey(pt, "interval");
  const startIso = typeof interval?.startTime === "string" ? interval.startTime : null;
  const endIso = typeof interval?.endTime === "string" ? interval.endTime : null;
  if (!startIso) return null;

  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) return null;
  const endMs = endIso && !Number.isNaN(Date.parse(endIso)) ? Date.parse(endIso) : startMs + 30 * 60_000;
  const durationMin = Math.max(1, Math.round((endMs - startMs) / 60_000));

  const exerciseObj = findObjectByKey(pt, "exercise") ?? (pt as Record<string, unknown>);
  const rawType =
    (typeof exerciseObj.exerciseType === "string" && exerciseObj.exerciseType) ||
    (typeof exerciseObj.displayName === "string" && exerciseObj.displayName) ||
    (typeof exerciseObj.activityType === "string" && exerciseObj.activityType) ||
    "Workout";
  const title = formatGoogleExerciseTitle(rawType);
  const lower = title.toLowerCase();

  const category: Workout["category"] =
    lower.includes("strength") || lower.includes("weight") || lower.includes("lift")
      ? "strength"
      : lower.includes("run") ||
          lower.includes("treadmill") ||
          lower.includes("cycl") ||
          lower.includes("bike") ||
          lower.includes("swim") ||
          lower.includes("row") ||
          lower.includes("hike") ||
          lower.includes("walk") ||
          lower.includes("elliptical") ||
          lower.includes("cardio")
        ? "cardio"
        : "other";

  const distMm = extractNumeric(pt, ["distanceMillimeters"]);
  const distM = extractNumeric(pt, ["distanceMeters", "meters"]);
  const distKmRaw = extractNumeric(pt, ["distanceKm", "kilometers"]);
  let distanceKm: number | null = null;
  if (distKmRaw !== null && distKmRaw > 0) distanceKm = Math.round(distKmRaw * 100) / 100;
  else if (distM !== null && distM > 0) distanceKm = Math.round((distM / 1000) * 100) / 100;
  else if (distMm !== null && distMm > 0) distanceKm = Math.round((distMm / 1_000_000) * 100) / 100;

  const avgPaceMinPerKm =
    distanceKm && distanceKm > 0.2 && (lower.includes("run") || lower.includes("treadmill"))
      ? Math.round((durationMin / distanceKm) * 100) / 100
      : null;

  const avgHr = extractNumeric(pt, ["averageHeartRateBpm", "avgHeartRateBpm", "averageBeatsPerMinute"]);
  const maxHr = extractNumeric(pt, ["maxHeartRateBpm", "maxBeatsPerMinute"]);
  const kcal = extractNumeric(pt, ["calories", "activeCalories", "kilocalories", "energyBurned"]);

  const pointName = typeof pt.name === "string" ? pt.name : `${startIso}:${title}`;
  const extId = `google_health:${pointName}`;

  return {
    id: `gh_${crypto.createHash("sha1").update(extId).digest("hex").slice(0, 12)}`,
    externalId: extId,
    source: "google_health",
    category,
    title,
    startedAt: new Date(startMs).toISOString(),
    endedAt: new Date(endMs).toISOString(),
    date: new Date(startMs).toISOString().slice(0, 10),
    durationMin,
    volumeKg: null,
    totalSets: null,
    distanceKm,
    avgPaceMinPerKm,
    avgHrBpm: avgHr !== null ? Math.round(avgHr) : null,
    maxHrBpm: maxHr !== null ? Math.round(maxHr) : null,
    activeKcal: kcal !== null ? Math.round(kcal) : null,
    hrZones: null,
    exercises: [],
    notes: "Synced from Fitbit / Google Health",
  };
}
