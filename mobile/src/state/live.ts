import { AppState } from "react-native";
import { computeStrain, getActivity, type LiveOption } from "@/lib/catalog";
import { emptyGps, type GpsState, GpsTracker, maxSpeedFor } from "@/lib/gps";
import { createId } from "@/lib/id";
import { startLocation, stopLocation } from "@/lib/location";
import { type HrRecording, HrRecorder } from "@/lib/session-hr";
import { readJson, writeJson } from "@/lib/storage";
import { createStore } from "@/lib/store";
import type { HrPoint, HrZones, PayloadSplit } from "@/lib/types";
import { buildWorkoutPayload } from "@/lib/workout-payload";
import { submitWorkout } from "./data";
import { onHrSample, setSimulatedIntensity } from "./hr";
import { currentMode } from "./settings";

const KEY = "helt.live.v1";
const SAVE_EVERY_MS = 10_000;
const RESUME_WITHIN_MS = 3 * 3_600_000;

export interface LiveSession {
  clientId: string;
  activityType: string;
  title: string;
  startedAt: number;
  /** Active time before the current stretch */
  accumulatedMs: number;
  /** Start of the current stretch, or null while paused */
  runningSince: number | null;
  gps: boolean;
  gpsMessage: string | null;
}

export const live = createStore<{ session: LiveSession | null }>({ session: null });

interface Snapshot {
  session: LiveSession;
  hr: HrRecording;
  gps: GpsState | null;
  savedAt: number;
}

let recorder = new HrRecorder();
let gps: GpsTracker | null = null;
let savedAt = 0;

export const activeMs = (s: LiveSession, now = Date.now()): number =>
  s.accumulatedMs + (s.runningSince === null ? 0 : Math.max(0, now - s.runningSince));

function persist(): void {
  const { session } = live.get();
  savedAt = Date.now();
  const snapshot: Snapshot | null = session && {
    session,
    hr: recorder.snapshot(),
    gps: gps?.snapshot() ?? null,
    savedAt,
  };
  void writeJson(KEY, snapshot);
}

const update = (patch: Partial<LiveSession>) => {
  const { session } = live.get();
  if (!session) return;
  live.set({ session: { ...session, ...patch } });
  persist();
};

const simulate = (activityType: string) =>
  setSimulatedIntensity(getActivity(activityType).isRecoveryModality ? "recovery" : "cardio");

/** Restores a session after the app was killed, and wires the sensors. Call once at launch. */
export async function loadLive(): Promise<void> {
  const saved = await readJson<Snapshot>(KEY);
  await stopLocation();
  if (saved?.session) {
    // iOS may end a suspended app in the middle of a sauna or a run. Soon after, the session is
    // still going on. Much later it was forgotten, so it waits, paused, at its last save.
    const forgotten = Date.now() - saved.savedAt > RESUME_WITHIN_MS;
    const session: LiveSession = forgotten
      ? { ...saved.session, accumulatedMs: activeMs(saved.session, saved.savedAt), runningSince: null }
      : saved.session;
    recorder = new HrRecorder(saved.hr);
    if (session.gps) gps = new GpsTracker(maxSpeedFor(session.activityType), saved.gps ?? emptyGps());
    live.set({ session });
    simulate(session.activityType);
    if (session.gps && session.runningSince !== null) void startGps();
  }
  onHrSample((sample) => {
    const { session } = live.get();
    if (!session || session.runningSince === null) return;
    if (recorder.add(sample, activeMs(session, sample.at))) gps?.addHr(sample);
    if (Date.now() - savedAt > SAVE_EVERY_MS) persist();
  });
  AppState.addEventListener("change", (state) => {
    if (state !== "active" && live.get().session) persist();
  });
}

async function startGps(): Promise<void> {
  const clientId = live.get().session?.clientId;
  const message = await startLocation((fix) => {
    const { session } = live.get();
    if (!session || session.runningSince === null) return;
    gps?.addFix(fix, activeMs(session, fix.at));
    if (Date.now() - savedAt > SAVE_EVERY_MS) persist();
  });
  const { session } = live.get();
  // Paused, finished or replaced while the permission prompt was open
  if (!session || session.clientId !== clientId || session.runningSince === null) await stopLocation();
  else update({ gpsMessage: message });
}

export function startLive(option: LiveOption, useGps: boolean): void {
  recorder = new HrRecorder();
  gps = useGps ? new GpsTracker(maxSpeedFor(option.activityType)) : null;
  const now = Date.now();
  live.set({
    session: {
      clientId: createId(),
      activityType: option.activityType,
      title: option.title,
      startedAt: now,
      accumulatedMs: 0,
      runningSince: now,
      gps: useGps,
      gpsMessage: null,
    },
  });
  persist();
  simulate(option.activityType);
  if (useGps) void startGps();
}

export function pauseLive(): void {
  const { session } = live.get();
  if (!session || session.runningSince === null) return;
  recorder.breakContinuity();
  gps?.breakContinuity();
  update({ accumulatedMs: activeMs(session), runningSince: null });
  if (session.gps) void stopLocation();
}

export function resumeLive(): void {
  const { session } = live.get();
  if (!session || session.runningSince !== null) return;
  update({ runningSince: Date.now() });
  if (session.gps) void startGps();
}

export interface LiveReadout {
  elapsedMs: number;
  zones: HrZones;
  strain: number;
  /** True while strain comes from time alone because heart rate is missing */
  strainEstimated: boolean;
  avgHr: number | null;
  maxHr: number | null;
  curve: HrPoint[];
  distanceKm: number | null;
  paceMinPerKm: number | null;
  avgPaceMinPerKm: number | null;
  splits: PayloadSplit[];
}

export function readLive(session: LiveSession, now = Date.now()): LiveReadout {
  const elapsedMs = activeMs(session, now);
  const durationMin = elapsedMs / 60_000;
  const zones = recorder.zonesFor(durationMin);
  const distanceKm = gps?.distanceKm ?? null;
  return {
    elapsedMs,
    zones: recorder.zoneMinutes,
    strain: computeStrain({ activityType: session.activityType, durationMin, zones }),
    strainEstimated: zones === null,
    avgHr: recorder.avg,
    maxHr: recorder.max,
    curve: recorder.stream(),
    distanceKm,
    paceMinPerKm: gps?.currentPace(elapsedMs) ?? null,
    avgPaceMinPerKm: distanceKm && distanceKm > 0.05 ? durationMin / distanceKm : null,
    splits: gps?.splits ?? [],
  };
}

export const isHrSimulated = () => recorder.source === "simulator";

/** Saves on this phone and queues the upload. Throws if it could not be stored. */
export async function finishLive(extra: { notes: string; distanceKm: number | null }): Promise<void> {
  pauseLive();
  const { session } = live.get();
  if (!session) return;
  const payload = buildWorkoutPayload({
    clientId: session.clientId,
    activityType: session.activityType,
    title: session.title,
    startedAt: session.startedAt,
    endedAt: Date.now(),
    activeMs: session.accumulatedMs,
    hr: recorder,
    includeHr: !isHrSimulated() || currentMode() === "demo",
    distanceKm: extra.distanceKm ?? gps?.distanceKm ?? null,
    splits: gps?.splits,
    notes: extra.notes,
  });
  await submitWorkout(payload);
  discardLive();
}

export function discardLive(): void {
  live.set({ session: null });
  void stopLocation();
  recorder = new HrRecorder();
  gps = null;
  setSimulatedIntensity("rest");
  persist();
}
