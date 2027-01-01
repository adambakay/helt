import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb, isPostgresConfigured } from "@/db";
import { ensurePostgresSchema } from "@/db/ensure-schema";
import {
  dailyVitals,
  foodLogs,
  oauthTokens,
  syncRuns,
  userProfile,
  userStatus,
  workoutRoutines,
  workouts,
} from "@/db/schema";
import { generateSeedDataset } from "@/lib/seed-data";
import { findActivityDefinition } from "@/lib/activity-catalog";
import { STARTER_ROUTINES } from "@/lib/starter-routines";
import type {
  DailyVital,
  FoodLog,
  IntegrationStatus,
  MealType,
  OAuthTokenRecord,
  SyncRun,
  UserHealthStatus,
  UserHealthStatusKind,
  UserProfile,
  Workout,
  WorkoutRoutine,
} from "@/types/health";

interface LocalStoreData {
  vitals: DailyVital[];
  workouts: Workout[];
  foodLogs: FoodLog[];
  tokens: Record<string, OAuthTokenRecord>;
  syncRuns: SyncRun[];
  userStatus?: UserHealthStatus;
  userProfile?: UserProfile;
  routines?: WorkoutRoutine[];
}

const LOCAL_STORE_PATH = path.join(process.cwd(), ".data", "local-store.json");

const WORKOUT_SOURCE_PRIORITY: Record<Workout["source"], number> = {
  helt_mobile: 6,
  hevy: 5,
  apple_health: 4,
  strava: 4,
  garmin: 4,
  polar: 4,
  whoop: 3,
  oura: 3,
  withings: 3,
  amazfit: 3,
  google_health: 2,
  file_import: 2,
  manual: 1,
  seed: 0,
};

/**
 * Merges a new DailyVital into an existing one.
 * When `fillMissingOnly` is true (e.g. Apple Health secondary sync),
 * only null fields on the existing record are populated — preventing
 * double-counting or overwriting Fitbit Air / Google Health overnight vitals.
 */
function blendVo2Max(
  existing: DailyVital,
  incoming: DailyVital,
): number | null {
  if (existing.vo2Max !== null && incoming.vo2Max !== null) {
    if (existing.source !== incoming.source) {
      return Math.round(((existing.vo2Max + incoming.vo2Max) / 2) * 10) / 10;
    }
    return incoming.vo2Max;
  }
  return incoming.vo2Max ?? existing.vo2Max;
}

export function mergeDailyVital(
  existing: DailyVital | undefined,
  incoming: DailyVital,
  fillMissingOnly = false,
): DailyVital {
  if (!existing) return incoming;
  if (!fillMissingOnly) {
    const mergedVo2 =
      existing.source === "apple_health" &&
      incoming.source === "google_health" &&
      existing.vo2Max !== null &&
      incoming.vo2Max !== null
        ? Math.round(((existing.vo2Max + incoming.vo2Max) / 2) * 10) / 10
        : (incoming.vo2Max ?? existing.vo2Max);
    return {
      ...existing,
      ...Object.fromEntries(
        Object.entries(incoming).filter(([, v]) => v !== null && v !== undefined),
      ),
      vo2Max: mergedVo2,
      date: existing.date,
      syncedAt: incoming.syncedAt,
    } as DailyVital;
  }

  return {
    ...existing,
    hrvRmssdMs: existing.hrvRmssdMs ?? incoming.hrvRmssdMs,
    restingHrBpm: existing.restingHrBpm ?? incoming.restingHrBpm,
    sleepDurationMin: existing.sleepDurationMin ?? incoming.sleepDurationMin,
    sleepDeepMin: existing.sleepDeepMin ?? incoming.sleepDeepMin,
    sleepRemMin: existing.sleepRemMin ?? incoming.sleepRemMin,
    sleepLightMin: existing.sleepLightMin ?? incoming.sleepLightMin,
    sleepAwakeMin: existing.sleepAwakeMin ?? incoming.sleepAwakeMin,
    sleepEfficiencyPct: existing.sleepEfficiencyPct ?? incoming.sleepEfficiencyPct,
    bedtimeMinFromMidnight:
      existing.bedtimeMinFromMidnight ?? incoming.bedtimeMinFromMidnight,
    wakeMinFromMidnight: existing.wakeMinFromMidnight ?? incoming.wakeMinFromMidnight,
    spo2Pct: existing.spo2Pct ?? incoming.spo2Pct,
    respiratoryRateRpm: existing.respiratoryRateRpm ?? incoming.respiratoryRateRpm,
    skinTempDeltaC: existing.skinTempDeltaC ?? incoming.skinTempDeltaC,
    vo2Max: blendVo2Max(existing, incoming),
    weightKg: incoming.weightKg ?? existing.weightKg ?? null,
    steps: existing.steps ?? incoming.steps,
    activeZoneMin: existing.activeZoneMin ?? incoming.activeZoneMin,
    activeKcal: existing.activeKcal ?? incoming.activeKcal,
    syncedAt: incoming.syncedAt,
  };
}

const OVERLAP_WINDOW_MS = 15 * 60_000;

const startsTogether = (a: Workout, b: Workout) =>
  Math.abs(Date.parse(a.startedAt) - Date.parse(b.startedAt)) <= OVERLAP_WINDOW_MS;

/**
 * Whether a mobile session and a device recording can be the same activity. "other" on a
 * device means it did not classify the session. "other" in the app is a walk or golf, which
 * devices file under cardio.
 */
function categoriesCompatible(mobile: Workout, device: Workout): boolean {
  return (
    mobile.category === device.category ||
    device.category === "other" ||
    (mobile.category === "other" && device.category === "cardio")
  );
}

/**
 * A session saved from the Helt app is an explicit user entry, so it only merges with a
 * device recording of the same effort (compatible category, intervals that mostly coincide).
 * It never merges with another user-logged session: a warm-up row and the lift after it are
 * separate. Sets logged elsewhere (Hevy) merge only if the mobile session has none of its own,
 * because merging would otherwise drop one of the two logs.
 */
function canMergeWorkouts(a: Workout, b: Workout): boolean {
  if (a.source !== "helt_mobile" && b.source !== "helt_mobile") return true;
  const [mobile, device] = a.source === "helt_mobile" ? [a, b] : [b, a];
  if (device.source === "helt_mobile" || device.source === "manual") return false;
  if (!categoriesCompatible(mobile, device)) return false;
  if (device.exercises.length > 0) {
    if (mobile.category !== "strength" || device.category !== "strength") return false;
    if (!mobile.exercises.every((ex) => ex.importedFrom === device.externalId)) return false;
  }

  const [aStart, aEnd, bStart, bEnd] = [a.startedAt, a.endedAt, b.startedAt, b.endedAt].map(
    (iso) => new Date(iso).getTime(),
  );
  const shared = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
  return shared > 0 && shared >= 0.5 * Math.max(aEnd - aStart, bEnd - bStart);
}

/**
 * Exercise data to keep on `primary`, borrowing from `other` when only it logged sets.
 * Borrowed sets remember their origin, so a later sync of an edited Hevy workout updates them.
 */
function mergeStrengthFields(
  primary: Workout,
  other: Workout,
): Pick<Workout, "exercises" | "volumeKg" | "totalSets"> {
  const borrow =
    primary.exercises.every((ex) => ex.importedFrom === other.externalId) &&
    other.exercises.length > 0 &&
    primary.category === "strength" &&
    other.category === "strength";
  const source = borrow ? other : primary;
  const tag = borrow && primary.source === "helt_mobile" && other.source !== "helt_mobile";
  return {
    exercises: tag
      ? other.exercises.map((ex) => ({ ...ex, importedFrom: other.externalId }))
      : source.exercises,
    volumeKg: source.volumeKg,
    totalSets: source.totalSets,
  };
}

/** Notes for a mobile session. Keeps text a person wrote; device rows carry boilerplate. */
function mergeNotes(primary: Workout, other: Workout): string | null {
  const own = primary.notes;
  if (primary.source !== "helt_mobile") return own;
  if (other.source !== "helt_mobile" && other.source !== "hevy") return own;
  if (!own || !other.notes) return own || other.notes;
  if (own.includes(other.notes)) return own;
  if (other.notes.includes(own)) return other.notes;
  return `${own}\n\n${other.notes}`;
}

/** `primary` with its gaps (HR, kcal, zones, distance, sets) filled from `other`. */
function enrichWorkout(primary: Workout, other: Workout): Workout {
  return {
    ...primary,
    ...mergeStrengthFields(primary, other),
    notes: mergeNotes(primary, other),
    avgHrBpm: primary.avgHrBpm ?? other.avgHrBpm,
    maxHrBpm: primary.maxHrBpm ?? other.maxHrBpm,
    activeKcal: primary.activeKcal ?? other.activeKcal,
    hrZones: primary.hrZones ?? other.hrZones,
    cardioDetails: primary.cardioDetails ?? other.cardioDetails ?? null,
    distanceKm: primary.distanceKm ?? other.distanceKm,
    avgPaceMinPerKm: primary.avgPaceMinPerKm ?? other.avgPaceMinPerKm,
  };
}

/** Index of a stored row that records the same effort as `next`, mobile sessions first. */
function findOverlap(rows: Workout[], next: Workout): number {
  const matches = (w: Workout) => w !== next && startsTogether(w, next) && canMergeWorkouts(w, next);
  const mobile = rows.findIndex((w) => w.source === "helt_mobile" && matches(w));
  return mobile !== -1 ? mobile : rows.findIndex(matches);
}

/**
 * Merges `incoming` into `existing`. Rows that did not change keep their reference.
 * `absorbedIds` lists the external ids of rows that now live inside a mobile session.
 */
export function mergeWorkouts(
  existing: Workout[],
  incoming: Workout[],
): { merged: Workout[]; absorbedIds: string[] } {
  const result = [...existing];
  const absorbedIds = new Set<string>();

  for (const next of incoming) {
    let at = result.findIndex((w) => w.externalId === next.externalId);
    if (at !== -1) {
      const prev = result[at];
      const keepOverride = Boolean(prev.userOverridden);
      result[at] = {
        ...enrichWorkout(next, prev),
        title: keepOverride ? prev.title : next.title,
        category: keepOverride ? prev.category : next.category,
        activityType: keepOverride ? (prev.activityType ?? null) : (next.activityType ?? prev.activityType ?? null),
        userOverridden: keepOverride || Boolean(next.userOverridden),
      };
    } else {
      at = findOverlap(result, next);
      if (at === -1) {
        at = result.push(next) - 1;
      } else {
        const current = result[at];
        const nextWins =
          (WORKOUT_SOURCE_PRIORITY[next.source] ?? 0) > (WORKOUT_SOURCE_PRIORITY[current.source] ?? 0);
        // The winner keeps its own values and takes what it lacks, e.g. watch HR for a Hevy lift
        const [winner, loser] = nextWins ? [next, current] : [current, next];
        result[at] = enrichWorkout(winner, loser);
        if (winner.source === "helt_mobile") absorbedIds.add(loser.externalId);
      }
    }

    // A mobile session can overlap several rows, and a retry can find rows that an earlier
    // version or an interrupted save left behind. Absorb them all.
    for (;;) {
      const row = result[at];
      const other = result.findIndex(
        (w) =>
          w !== row &&
          (w.source === "helt_mobile" || row.source === "helt_mobile") &&
          startsTogether(w, row) &&
          canMergeWorkouts(w, row),
      );
      if (other === -1) break;
      const [keep, drop] = row.source === "helt_mobile" ? [at, other] : [other, at];
      const kept = enrichWorkout(result[keep], result[drop]);
      absorbedIds.add(result[drop].externalId);
      result[keep] = kept;
      result.splice(drop, 1);
      at = result.indexOf(kept);
    }
  }

  result.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { merged: result, absorbedIds: [...absorbedIds] };
}

/**
 * Deduplicates overlapping workouts within ±15 minutes of start time.
 * Priority: helt_mobile > hevy > apple_health > google_health > manual > seed.
 * When a lower-priority source overlaps a higher-priority one (e.g. Apple Watch HR
 * recorded during a Hevy lift), enriches HR/kcal/zones without creating a duplicate row.
 */
export function deduplicateWorkouts(existing: Workout[], incoming: Workout[]): Workout[] {
  return mergeWorkouts(existing, incoming).merged;
}

function readLocalStore(): LocalStoreData {
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      const raw = fs.readFileSync(LOCAL_STORE_PATH, "utf-8");
      return JSON.parse(raw) as LocalStoreData;
    }
  } catch {
    // Fall through to regenerate
  }
  const seed = generateSeedDataset(180);
  const initial: LocalStoreData = {
    vitals: seed.vitals,
    workouts: seed.workouts,
    foodLogs: seed.foodLogs,
    tokens: {},
    syncRuns: [],
  };
  writeLocalStore(initial);
  return initial;
}

function writeLocalStore(data: LocalStoreData): void {
  try {
    fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch {
    // Read-only filesystem fallback
  }
}

let memoryFallback: LocalStoreData | null = null;
function getLocalData(): LocalStoreData {
  if (!memoryFallback) {
    memoryFallback = readLocalStore();
  }
  return memoryFallback;
}
function saveLocalData(data: LocalStoreData): void {
  memoryFallback = data;
  writeLocalStore(data);
}

export async function getVitals(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<DailyVital[]> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    return data.vitals
      .filter((v) => (!params?.startDate || v.date >= params.startDate) && (!params?.endDate || v.date <= params.endDate))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  await ensurePostgresSchema();
  const db = getDb();
  const conditions = [];
  if (params?.startDate) conditions.push(gte(dailyVitals.date, params.startDate));
  if (params?.endDate) conditions.push(lte(dailyVitals.date, params.endDate));

  const rows = await db
    .select()
    .from(dailyVitals)
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  return rows
    .map((r) => ({
      date: r.date,
      hrvRmssdMs: r.hrvRmssdMs,
      restingHrBpm: r.restingHrBpm,
      sleepDurationMin: r.sleepDurationMin,
      sleepDeepMin: r.sleepDeepMin,
      sleepRemMin: r.sleepRemMin,
      sleepLightMin: r.sleepLightMin,
      sleepAwakeMin: r.sleepAwakeMin,
      sleepEfficiencyPct: r.sleepEfficiencyPct,
      bedtimeMinFromMidnight: r.bedtimeMinFromMidnight,
      wakeMinFromMidnight: r.wakeMinFromMidnight,
      spo2Pct: r.spo2Pct,
      respiratoryRateRpm: r.respiratoryRateRpm,
      skinTempDeltaC: r.skinTempDeltaC,
      vo2Max: r.vo2Max,
      weightKg: r.weightKg ?? null,
      steps: r.steps,
      activeZoneMin: r.activeZoneMin,
      activeKcal: r.activeKcal,
      source: (r.source as DailyVital["source"]) ?? "google_health",
      syncedAt: r.syncedAt.toISOString(),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function upsertVitals(
  records: DailyVital[],
  options?: { fillMissingOnly?: boolean },
): Promise<number> {
  if (records.length === 0) return 0;
  const fillMissingOnly = options?.fillMissingOnly ?? false;

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const byDate = new Map(data.vitals.map((v) => [v.date, v]));
    for (const rec of records) {
      byDate.set(rec.date, mergeDailyVital(byDate.get(rec.date), rec, fillMissingOnly));
    }
    data.vitals = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    saveLocalData(data);
    return records.length;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const existingRows = await getVitals();
  const existingByDate = new Map(existingRows.map((v) => [v.date, v]));

  for (const incoming of records) {
    const rec = mergeDailyVital(existingByDate.get(incoming.date), incoming, fillMissingOnly);
    await db
      .insert(dailyVitals)
      .values({
        date: rec.date,
        hrvRmssdMs: rec.hrvRmssdMs,
        restingHrBpm: rec.restingHrBpm,
        sleepDurationMin: rec.sleepDurationMin,
        sleepDeepMin: rec.sleepDeepMin,
        sleepRemMin: rec.sleepRemMin,
        sleepLightMin: rec.sleepLightMin,
        sleepAwakeMin: rec.sleepAwakeMin,
        sleepEfficiencyPct: rec.sleepEfficiencyPct,
        bedtimeMinFromMidnight: rec.bedtimeMinFromMidnight,
        wakeMinFromMidnight: rec.wakeMinFromMidnight,
        spo2Pct: rec.spo2Pct,
        respiratoryRateRpm: rec.respiratoryRateRpm,
        skinTempDeltaC: rec.skinTempDeltaC,
        vo2Max: rec.vo2Max,
        weightKg: rec.weightKg ?? null,
        steps: rec.steps,
        activeZoneMin: rec.activeZoneMin,
        activeKcal: rec.activeKcal,
        source: rec.source,
        syncedAt: new Date(rec.syncedAt),
      })
      .onConflictDoUpdate({
        target: dailyVitals.date,
        set: {
          hrvRmssdMs: rec.hrvRmssdMs,
          restingHrBpm: rec.restingHrBpm,
          sleepDurationMin: rec.sleepDurationMin,
          sleepDeepMin: rec.sleepDeepMin,
          sleepRemMin: rec.sleepRemMin,
          sleepLightMin: rec.sleepLightMin,
          sleepAwakeMin: rec.sleepAwakeMin,
          sleepEfficiencyPct: rec.sleepEfficiencyPct,
          bedtimeMinFromMidnight: rec.bedtimeMinFromMidnight,
          wakeMinFromMidnight: rec.wakeMinFromMidnight,
          spo2Pct: rec.spo2Pct,
          respiratoryRateRpm: rec.respiratoryRateRpm,
          skinTempDeltaC: rec.skinTempDeltaC,
          vo2Max: rec.vo2Max,
          weightKg: rec.weightKg ?? null,
          steps: rec.steps,
          activeZoneMin: rec.activeZoneMin,
          activeKcal: rec.activeKcal,
          source: rec.source,
          syncedAt: new Date(rec.syncedAt),
        },
      });
  }
  return records.length;
}

function rowToWorkout(r: typeof workouts.$inferSelect): Workout {
  return {
    id: r.id,
    externalId: r.externalId,
    source: r.source as Workout["source"],
    category: (r.category as Workout["category"]) ?? "other",
    activityType: r.activityType ?? null,
    userOverridden: Boolean(r.userOverridden),
    title: r.title,
    startedAt: r.startedAt.toISOString(),
    endedAt: r.endedAt.toISOString(),
    date: r.date,
    durationMin: r.durationMin,
    volumeKg: r.volumeKg,
    totalSets: r.totalSets,
    distanceKm: r.distanceKm,
    avgPaceMinPerKm: r.avgPaceMinPerKm,
    avgHrBpm: r.avgHrBpm,
    maxHrBpm: r.maxHrBpm,
    activeKcal: r.activeKcal,
    hrZones: r.hrZones ?? null,
    cardioDetails: r.cardioDetails ?? null,
    exercises: r.exercises ?? [],
    notes: r.notes,
  };
}

export async function getWorkouts(params?: {
  startDate?: string;
  endDate?: string;
  limit?: number;
}): Promise<Workout[]> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const filtered = data.workouts
      .filter((w) => (!params?.startDate || w.date >= params.startDate) && (!params?.endDate || w.date <= params.endDate))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return params?.limit ? filtered.slice(0, params.limit) : filtered;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const conditions = [];
  if (params?.startDate) conditions.push(gte(workouts.date, params.startDate));
  if (params?.endDate) conditions.push(lte(workouts.date, params.endDate));

  const query = db
    .select()
    .from(workouts)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(workouts.startedAt));

  const rows = params?.limit ? await query.limit(params.limit) : await query;
  return rows.map(rowToWorkout);
}

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/**
 * Runs `work` in one transaction while holding the lock every workout writer takes. Merging
 * reads all rows before it writes, so two writers at once would miss each other's rows. Use
 * only `tx` inside: a second pool connection could wait for this one forever.
 */
async function withWorkoutsLock<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  await ensurePostgresSchema();
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('helt.workouts'))`);
    return work(tx);
  });
}

export async function upsertWorkouts(records: Workout[]): Promise<number> {
  if (records.length === 0) return 0;

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.workouts = deduplicateWorkouts(data.workouts, records);
    saveLocalData(data);
    return records.length;
  }

  await withWorkoutsLock(async (tx) => {
    const existing = (await tx.select().from(workouts).orderBy(desc(workouts.startedAt))).map(rowToWorkout);
    const { merged, absorbedIds } = mergeWorkouts(existing, records);

    // A device row absorbed by a mobile session would otherwise stay behind and count twice
    if (absorbedIds.length > 0) {
      await tx.delete(workouts).where(inArray(workouts.externalId, absorbedIds));
    }

    // Unchanged rows keep their reference, so only write what changed
    const untouched = new Set(existing);
    for (const rec of merged) {
      if (untouched.has(rec)) continue;
      const values = {
        category: rec.category,
        title: rec.title,
        startedAt: new Date(rec.startedAt),
        endedAt: new Date(rec.endedAt),
        date: rec.date,
        durationMin: rec.durationMin,
        volumeKg: rec.volumeKg,
        totalSets: rec.totalSets,
        distanceKm: rec.distanceKm,
        avgPaceMinPerKm: rec.avgPaceMinPerKm,
        avgHrBpm: rec.avgHrBpm,
        maxHrBpm: rec.maxHrBpm,
        activeKcal: rec.activeKcal,
        hrZones: rec.hrZones,
        cardioDetails: rec.cardioDetails ?? null,
        exercises: rec.exercises,
        activityType: rec.activityType ?? null,
        userOverridden: Boolean(rec.userOverridden),
        notes: rec.notes,
      };
      await tx
        .insert(workouts)
        .values({ id: rec.id, externalId: rec.externalId, source: rec.source, ...values })
        .onConflictDoUpdate({ target: workouts.externalId, set: values });
    }
  });
  return records.length;
}

/**
 * Persist a completed mobile session and return it as stored (including any HR or sets
 * merged in from a device recording of the same effort).
 */
export async function saveMobileWorkout(record: Workout): Promise<Workout> {
  await upsertWorkouts([record]);
  const sameDay = await getWorkouts({ startDate: record.date, endDate: record.date });
  const stored = sameDay.find((w) => w.externalId === record.externalId);
  if (!stored) throw new Error(`Workout ${record.externalId} was not persisted`);
  return stored;
}

/**
 * Reclassify an existing workout (e.g. Fitbit "Other" -> "Sauna") and lock
 * userOverridden=true so future device syncs preserve the user's classification.
 */
export async function reclassifyWorkout(
  id: string,
  activityTypeOrName: string,
  customTitle?: string,
): Promise<Workout | null> {
  const def = findActivityDefinition(activityTypeOrName);
  const nextTitle = customTitle?.trim() || def?.label || activityTypeOrName.trim();
  const nextCategory: Workout["category"] = def?.category ?? "other";
  const nextActivityType = def?.id ?? null;

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const idx = data.workouts.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    const updated: Workout = {
      ...data.workouts[idx],
      title: nextTitle,
      category: nextCategory,
      activityType: nextActivityType,
      userOverridden: true,
    };
    data.workouts[idx] = updated;
    saveLocalData(data);
    return updated;
  }

  const rows = await withWorkoutsLock((tx) =>
    tx
      .update(workouts)
      .set({
        title: nextTitle,
        category: nextCategory,
        activityType: nextActivityType,
        userOverridden: true,
      })
      .where(eq(workouts.id, id))
      .returning(),
  );
  return rows.length > 0 ? rowToWorkout(rows[0]) : null;
}

/**
 * Log a manual or MCP activity (e.g. Sauna, Cold Plunge, Stretching, Run) directly.
 */
export async function createManualActivity(input: {
  activityType: string;
  title?: string;
  durationMin: number;
  date?: string;
  startedAt?: string;
  avgHrBpm?: number | null;
  activeKcal?: number | null;
  notes?: string | null;
}): Promise<Workout> {
  const def = findActivityDefinition(input.activityType);
  const now = new Date();
  const started = input.startedAt
    ? new Date(input.startedAt)
    : input.date
      ? new Date(`${input.date}T12:00:00.000Z`)
      : now;
  const durationMin = Math.max(1, Math.round(input.durationMin));
  const ended = new Date(started.getTime() + durationMin * 60_000);
  const date = input.date ?? started.toISOString().slice(0, 10);
  const id = `act_${crypto.randomUUID().slice(0, 12)}`;

  const record: Workout = {
    id,
    externalId: id,
    source: "manual",
    category: def?.category ?? "other",
    activityType: def?.id ?? null,
    userOverridden: true,
    title: input.title?.trim() || def?.label || input.activityType.trim(),
    startedAt: started.toISOString(),
    endedAt: ended.toISOString(),
    date,
    durationMin,
    volumeKg: null,
    totalSets: null,
    distanceKm: null,
    avgPaceMinPerKm: null,
    avgHrBpm: input.avgHrBpm ?? null,
    maxHrBpm: null,
    activeKcal: input.activeKcal ?? null,
    hrZones: null,
    cardioDetails: null,
    exercises: [],
    notes: input.notes ?? null,
  };

  await upsertWorkouts([record]);
  return record;
}

function rowToRoutine(r: typeof workoutRoutines.$inferSelect): WorkoutRoutine {
  return {
    id: r.id,
    name: r.name,
    ...(r.notes ? { notes: r.notes } : {}),
    exercises: r.exercises ?? [],
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Lists routines in creation order, storing the starter set first when none exist. */
export async function getRoutines(): Promise<WorkoutRoutine[]> {
  const now = new Date();

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    if (!data.routines || data.routines.length === 0) {
      data.routines = STARTER_ROUTINES.map((r) => ({ ...r, updatedAt: now.toISOString() }));
      saveLocalData(data);
    }
    return [...data.routines];
  }

  await ensurePostgresSchema();
  const db = getDb();
  const list = () => db.select().from(workoutRoutines).orderBy(asc(workoutRoutines.createdAt));
  let rows = await list();
  if (rows.length === 0) {
    await db
      .insert(workoutRoutines)
      .values(
        STARTER_ROUTINES.map((r, idx) => ({
          id: r.id,
          name: r.name,
          notes: r.notes ?? null,
          exercises: r.exercises,
          createdAt: new Date(now.getTime() + idx), // keeps the starter order stable
          updatedAt: now,
        })),
      )
      .onConflictDoNothing();
    rows = await list();
  }
  return rows.map(rowToRoutine);
}

/** Creates a routine, or replaces the one with the same id. */
export async function saveRoutine(
  input: Omit<WorkoutRoutine, "id" | "updatedAt"> & { id?: string },
): Promise<WorkoutRoutine> {
  // Store the starters first, so saving before the first list does not suppress them
  const existing = await getRoutines();
  const routine: WorkoutRoutine = {
    id: input.id ?? `routine_${crypto.randomUUID().slice(0, 12)}`,
    name: input.name,
    ...(input.notes ? { notes: input.notes } : {}),
    exercises: input.exercises,
    updatedAt: new Date().toISOString(),
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.routines = existing.some((r) => r.id === routine.id)
      ? existing.map((r) => (r.id === routine.id ? routine : r))
      : [...existing, routine];
    saveLocalData(data);
    return routine;
  }

  const values = {
    name: routine.name,
    notes: routine.notes ?? null,
    exercises: routine.exercises,
    updatedAt: new Date(routine.updatedAt),
  };
  await getDb()
    .insert(workoutRoutines)
    .values({ id: routine.id, ...values })
    .onConflictDoUpdate({ target: workoutRoutines.id, set: values });
  return routine;
}

export async function deleteRoutine(id: string): Promise<boolean> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const before = data.routines ?? [];
    data.routines = before.filter((r) => r.id !== id);
    saveLocalData(data);
    return data.routines.length < before.length;
  }

  await ensurePostgresSchema();
  const deleted = await getDb()
    .delete(workoutRoutines)
    .where(eq(workoutRoutines.id, id))
    .returning({ id: workoutRoutines.id });
  return deleted.length > 0;
}

export async function getFoodLogs(params?: {
  startDate?: string;
  endDate?: string;
  limit?: number;
}): Promise<FoodLog[]> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const filtered = data.foodLogs
      .filter((f) => (!params?.startDate || f.date >= params.startDate) && (!params?.endDate || f.date <= params.endDate))
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
    return params?.limit ? filtered.slice(0, params.limit) : filtered;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const conditions = [];
  if (params?.startDate) conditions.push(gte(foodLogs.date, params.startDate));
  if (params?.endDate) conditions.push(lte(foodLogs.date, params.endDate));

  const query = db
    .select()
    .from(foodLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(foodLogs.loggedAt));

  const rows = params?.limit ? await query.limit(params.limit) : await query;
  return rows.map((r) => ({
    id: r.id,
    loggedAt: r.loggedAt.toISOString(),
    date: r.date,
    mealType: r.mealType as MealType,
    description: r.description,
    calories: r.calories,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatG: r.fatG,
    fiberG: r.fiberG,
    source: r.source as FoodLog["source"],
    notes: r.notes,
  }));
}

export async function createFoodLog(input: {
  description: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
  mealType?: MealType;
  date?: string;
  loggedAt?: string;
  source?: FoodLog["source"];
  notes?: string | null;
}): Promise<FoodLog> {
  const now = new Date();
  const loggedAt = input.loggedAt ?? now.toISOString();
  const date = input.date ?? loggedAt.slice(0, 10);
  const record: FoodLog = {
    id: `food_${crypto.randomUUID().slice(0, 12)}`,
    loggedAt,
    date,
    mealType: input.mealType ?? "snack",
    description: input.description,
    calories: Math.round(input.calories),
    proteinG: Math.round(input.proteinG * 10) / 10,
    carbsG: Math.round(input.carbsG * 10) / 10,
    fatG: Math.round(input.fatG * 10) / 10,
    fiberG: input.fiberG !== undefined && input.fiberG !== null ? Math.round(input.fiberG * 10) / 10 : null,
    source: input.source ?? "ui",
    notes: input.notes ?? null,
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.foodLogs.unshift(record);
    saveLocalData(data);
    return record;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db.insert(foodLogs).values({
    id: record.id,
    loggedAt: new Date(record.loggedAt),
    date: record.date,
    mealType: record.mealType,
    description: record.description,
    calories: record.calories,
    proteinG: record.proteinG,
    carbsG: record.carbsG,
    fatG: record.fatG,
    fiberG: record.fiberG,
    source: record.source,
    notes: record.notes,
  });
  return record;
}

export async function deleteFoodLog(id: string): Promise<boolean> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const before = data.foodLogs.length;
    data.foodLogs = data.foodLogs.filter((f) => f.id !== id);
    saveLocalData(data);
    return data.foodLogs.length < before;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const deleted = await db.delete(foodLogs).where(eq(foodLogs.id, id)).returning({ id: foodLogs.id });
  return deleted.length > 0;
}

export async function getOAuthToken(
  provider: OAuthTokenRecord["provider"],
): Promise<OAuthTokenRecord | null> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    return data.tokens[provider] ?? null;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const rows = await db
    .select()
    .from(oauthTokens)
    .where(eq(oauthTokens.provider, provider))
    .limit(1);
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    provider: r.provider as OAuthTokenRecord["provider"],
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    scope: r.scope,
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function saveOAuthToken(token: OAuthTokenRecord): Promise<void> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.tokens[token.provider] = token;
    saveLocalData(data);
    return;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db
    .insert(oauthTokens)
    .values({
      provider: token.provider,
      accessToken: token.accessToken,
      refreshToken: token.refreshToken,
      expiresAt: token.expiresAt ? new Date(token.expiresAt) : null,
      scope: token.scope,
      updatedAt: new Date(token.updatedAt),
    })
    .onConflictDoUpdate({
      target: oauthTokens.provider,
      set: {
        accessToken: token.accessToken,
        refreshToken: token.refreshToken,
        expiresAt: token.expiresAt ? new Date(token.expiresAt) : null,
        scope: token.scope,
        updatedAt: new Date(token.updatedAt),
      },
    });
}

export async function deleteOAuthToken(
  provider: OAuthTokenRecord["provider"],
): Promise<void> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    delete data.tokens[provider];
    saveLocalData(data);
    return;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db.delete(oauthTokens).where(eq(oauthTokens.provider, provider));
}

export async function recordSyncRun(run: Omit<SyncRun, "id">): Promise<SyncRun> {
  const full: SyncRun = {
    id: `sync_${crypto.randomUUID().slice(0, 12)}`,
    ...run,
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.syncRuns.unshift(full);
    data.syncRuns = data.syncRuns.slice(0, 50);
    saveLocalData(data);
    return full;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db.insert(syncRuns).values({
    id: full.id,
    provider: full.provider,
    status: full.status,
    recordsSynced: full.recordsSynced,
    errorMessage: full.errorMessage,
    startedAt: new Date(full.startedAt),
    finishedAt: new Date(full.finishedAt),
  });
  return full;
}

export async function getRecentSyncRuns(limit = 10): Promise<SyncRun[]> {
  if (!isPostgresConfigured()) {
    const data = getLocalData();
    return data.syncRuns.slice(0, limit);
  }

  await ensurePostgresSchema();
  const db = getDb();
  const rows = await db
    .select()
    .from(syncRuns)
    .orderBy(desc(syncRuns.startedAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider as SyncRun["provider"],
    status: r.status as SyncRun["status"],
    recordsSynced: r.recordsSynced,
    errorMessage: r.errorMessage,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt.toISOString(),
  }));
}

export async function getIntegrationStatus(): Promise<IntegrationStatus> {
  const [
    googleToken,
    hevyToken,
    ouraToken,
    whoopToken,
    polarToken,
    withingsToken,
    stravaToken,
    ultrahumanToken,
    runs,
  ] = await Promise.all([
    getOAuthToken("google_health"),
    getOAuthToken("hevy"),
    getOAuthToken("oura"),
    getOAuthToken("whoop"),
    getOAuthToken("polar"),
    getOAuthToken("withings"),
    getOAuthToken("strava"),
    getOAuthToken("ultrahuman"),
    getRecentSyncRuns(60),
  ]);

  const lastBy = (p: SyncRun["provider"]) => runs.find((r) => r.provider === p) ?? null;

  return {
    storageMode: isPostgresConfigured() ? "postgres" : "local_demo",
    googleHealth: {
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      connected: Boolean(googleToken?.accessToken),
      expiresAt: googleToken?.expiresAt ?? null,
      lastSync: lastBy("google_health"),
    },
    hevy: {
      configured: Boolean(process.env.HEVY_API_KEY || hevyToken?.accessToken),
      connected: Boolean(process.env.HEVY_API_KEY || hevyToken?.accessToken),
      lastSync: lastBy("hevy"),
    },
    appleHealth: {
      endpointPath: "/api/ingest/apple-health",
      lastSync: lastBy("apple_health"),
    },
    oura: {
      configured: Boolean(process.env.OURA_PERSONAL_ACCESS_TOKEN || ouraToken?.accessToken),
      connected: Boolean(process.env.OURA_PERSONAL_ACCESS_TOKEN || ouraToken?.accessToken),
      expiresAt: ouraToken?.expiresAt ?? null,
      lastSync: lastBy("oura"),
    },
    whoop: {
      configured: Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET),
      connected: Boolean(whoopToken?.accessToken),
      expiresAt: whoopToken?.expiresAt ?? null,
      lastSync: lastBy("whoop"),
    },
    polar: {
      configured: Boolean(process.env.POLAR_CLIENT_ID && process.env.POLAR_CLIENT_SECRET),
      connected: Boolean(polarToken?.accessToken),
      expiresAt: polarToken?.expiresAt ?? null,
      lastSync: lastBy("polar"),
    },
    withings: {
      configured: Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET),
      connected: Boolean(withingsToken?.accessToken),
      expiresAt: withingsToken?.expiresAt ?? null,
      lastSync: lastBy("withings"),
    },
    strava: {
      configured: Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET),
      connected: Boolean(stravaToken?.accessToken),
      expiresAt: stravaToken?.expiresAt ?? null,
      lastSync: lastBy("strava"),
    },
    ultrahuman: {
      configured: Boolean(process.env.ULTRAHUMAN_API_KEY || ultrahumanToken?.accessToken),
      connected: Boolean(process.env.ULTRAHUMAN_API_KEY || ultrahumanToken?.accessToken),
      expiresAt: ultrahumanToken?.expiresAt ?? null,
      lastSync: lastBy("ultrahuman"),
    },
    mcp: {
      endpointPath: "/api/mcp",
      authRequired: Boolean(process.env.MCP_API_KEY),
    },
  };
}

function isStatusExpired(status: UserHealthStatus): boolean {
  if (status.status === "active" || !status.expiresAt) return false;
  const today = new Date().toISOString().slice(0, 10);
  // Revert to active once the current date is past (or on) the expiration date
  return today >= status.expiresAt;
}

export async function saveUserHealthStatus(input: {
  status: UserHealthStatusKind;
  expiresAt: string | null;
  note?: string | null;
}): Promise<UserHealthStatus> {
  const normalized: UserHealthStatus = {
    status: input.status,
    expiresAt: input.status === "active" ? null : input.expiresAt,
    note: input.status === "active" ? null : (input.note ?? null),
    updatedAt: new Date().toISOString(),
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.userStatus = normalized;
    saveLocalData(data);
    return normalized;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db
    .insert(userStatus)
    .values({
      id: "default",
      status: normalized.status,
      expiresAt: normalized.expiresAt,
      note: normalized.note,
      updatedAt: new Date(normalized.updatedAt),
    })
    .onConflictDoUpdate({
      target: userStatus.id,
      set: {
        status: normalized.status,
        expiresAt: normalized.expiresAt,
        note: normalized.note,
        updatedAt: new Date(normalized.updatedAt),
      },
    });

  return normalized;
}

export async function getUserHealthStatus(): Promise<UserHealthStatus> {
  const defaultStatus: UserHealthStatus = {
    status: "active",
    expiresAt: null,
    note: null,
    updatedAt: new Date().toISOString(),
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    const cur = data.userStatus ?? defaultStatus;
    if (isStatusExpired(cur)) {
      return await saveUserHealthStatus({ status: "active", expiresAt: null, note: null });
    }
    return cur;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const rows = await db
    .select()
    .from(userStatus)
    .where(eq(userStatus.id, "default"))
    .limit(1);

  if (rows.length === 0) return defaultStatus;
  const r = rows[0];
  const cur: UserHealthStatus = {
    status: (r.status as UserHealthStatusKind) ?? "active",
    expiresAt: r.expiresAt ?? null,
    note: r.note ?? null,
    updatedAt: r.updatedAt.toISOString(),
  };

  if (isStatusExpired(cur)) {
    return await saveUserHealthStatus({ status: "active", expiresAt: null, note: null });
  }
  return cur;
}

function ageFromBirthDate(birthDate: string): number {
  const ms = Date.parse(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(ms)) return 30;
  const years = (Date.now() - ms) / (365.25 * 86_400_000);
  return Math.max(14, Math.min(110, Math.round(years * 10) / 10));
}

function normalizeSex(raw: unknown): "male" | "female" | "not_specified" {
  if (raw === "male" || raw === "female" || raw === "not_specified") return raw;
  return "not_specified";
}

export async function saveUserProfile(input: {
  birthDate: string;
  sex: "male" | "female" | "not_specified";
  heightCm: number;
  units: "metric" | "imperial";
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
}): Promise<UserProfile> {
  const chronologicalAge = ageFromBirthDate(input.birthDate);
  const normalized: UserProfile = {
    ...input,
    chronologicalAge,
    updatedAt: new Date().toISOString(),
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    data.userProfile = normalized;
    saveLocalData(data);
    return normalized;
  }

  await ensurePostgresSchema();
  const db = getDb();
  await db
    .insert(userProfile)
    .values({
      id: "default",
      birthDate: normalized.birthDate,
      chronologicalAge: Math.round(chronologicalAge),
      sex: normalized.sex,
      heightCm: normalized.heightCm,
      units: normalized.units,
      calorieTarget: normalized.calorieTarget,
      proteinTargetG: normalized.proteinTargetG,
      carbsTargetG: normalized.carbsTargetG,
      fatTargetG: normalized.fatTargetG,
      updatedAt: new Date(normalized.updatedAt),
    })
    .onConflictDoUpdate({
      target: userProfile.id,
      set: {
        birthDate: normalized.birthDate,
        chronologicalAge: Math.round(chronologicalAge),
        sex: normalized.sex,
        heightCm: normalized.heightCm,
        units: normalized.units,
        calorieTarget: normalized.calorieTarget,
        proteinTargetG: normalized.proteinTargetG,
        carbsTargetG: normalized.carbsTargetG,
        fatTargetG: normalized.fatTargetG,
        updatedAt: new Date(normalized.updatedAt),
      },
    });

  return normalized;
}

export async function getUserProfile(): Promise<UserProfile> {
  const defaultBirthDate = "1996-01-01";
  const defaultProfile: UserProfile = {
    birthDate: defaultBirthDate,
    chronologicalAge: ageFromBirthDate(defaultBirthDate),
    sex: "not_specified",
    heightCm: 175,
    units: "metric",
    calorieTarget: 2200,
    proteinTargetG: 165,
    carbsTargetG: 248,
    fatTargetG: 61,
    updatedAt: new Date().toISOString(),
  };

  if (!isPostgresConfigured()) {
    const data = getLocalData();
    if (!data.userProfile) return defaultProfile;
    const merged = { ...defaultProfile, ...data.userProfile };
    return {
      ...merged,
      chronologicalAge: ageFromBirthDate(merged.birthDate),
    };
  }

  await ensurePostgresSchema();
  const db = getDb();
  const rows = await db
    .select()
    .from(userProfile)
    .where(eq(userProfile.id, "default"))
    .limit(1);

  if (rows.length === 0) return defaultProfile;
  const r = rows[0];
  const birthDate = r.birthDate || defaultBirthDate;
  return {
    birthDate,
    chronologicalAge: ageFromBirthDate(birthDate),
    sex: normalizeSex(r.sex),
    heightCm: r.heightCm,
    units: r.units === "imperial" ? "imperial" : "metric",
    calorieTarget: r.calorieTarget ?? defaultProfile.calorieTarget,
    proteinTargetG: r.proteinTargetG ?? defaultProfile.proteinTargetG,
    carbsTargetG: r.carbsTargetG ?? defaultProfile.carbsTargetG,
    fatTargetG: r.fatTargetG ?? defaultProfile.fatTargetG,
    updatedAt: r.updatedAt.toISOString(),
  };
}
