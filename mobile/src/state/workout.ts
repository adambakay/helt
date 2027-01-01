import { AppState } from "react-native";
import { computeStrain } from "@/lib/catalog";
import { exerciseProfile, estimate1RM } from "@/lib/exercises";
import { haptics } from "@/lib/haptics";
import { type ExerciseHistory, type HistoryIndex, isWorking, type LoggedSet, lookupHistory, previousSet } from "@/lib/history";
import { createId } from "@/lib/id";
import { computeTarget, gradeSet, type OverloadTarget, type SetResult, targetForSet, type TargetSet } from "@/lib/overload";
import { type HrRecording, HrRecorder } from "@/lib/session-hr";
import { readJson, writeJson } from "@/lib/storage";
import { createStore } from "@/lib/store";
import type { Routine, SetType } from "@/lib/types";
import { buildWorkoutPayload, storedDurationMin } from "@/lib/workout-payload";
import { data, submitWorkout } from "./data";
import { onHrSample, setSimulatedIntensity } from "./hr";
import { currentMode } from "./settings";

const DRAFT_KEY = "helt.workout.v1";
const HR_KEY = "helt.workout.hr.v1";
export const DEFAULT_REST_SEC = 120;

export interface DraftSet {
  id: string;
  type: SetType;
  /** Raw input text; empty means "use the placeholder" */
  weight: string;
  /** Reps, or seconds for timed exercises */
  amount: string;
  done: boolean;
}

export interface DraftExercise {
  id: string;
  name: string;
  targetReps: string | null;
  restSec: number;
  timed: boolean;
  sets: DraftSet[];
}

export interface RestTimer {
  startedAt: number;
  endsAt: number;
}

export interface WorkoutDraft {
  clientId: string;
  title: string;
  startedAt: number;
  exercises: DraftExercise[];
  rest: RestTimer | null;
}

export interface SummaryLift {
  name: string;
  bestSet: LoggedSet | null;
  e1rm: number | null;
  e1rmDelta: number | null;
  hit: number;
  targeted: number;
  pr: boolean;
}

export interface WorkoutSummary {
  title: string;
  durationMin: number;
  volumeKg: number;
  workingSets: number;
  avgHr: number | null;
  strain: number;
  simulatedHrDropped: boolean;
  lifts: SummaryLift[];
}

interface State {
  draft: WorkoutDraft | null;
  summary: WorkoutSummary | null;
}

export const workout = createStore<State>({ draft: null, summary: null });

let recorder = new HrRecorder();
let hrSavedAt = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let restTimer: ReturnType<typeof setTimeout> | null = null;

// ── Persistence ──────────────────────────────────────────────────────────────

function persistNow(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const { draft } = workout.get();
  void writeJson(DRAFT_KEY, draft);
  void writeJson(HR_KEY, draft ? recorder.snapshot() : null);
  hrSavedAt = Date.now();
}

function commit(draft: WorkoutDraft | null): void {
  workout.set({ draft });
  saveTimer ??= setTimeout(persistNow, 400);
}

function edit(change: (d: WorkoutDraft) => WorkoutDraft): void {
  const { draft } = workout.get();
  if (draft) commit(change(draft));
}

const editExercise = (id: string, change: (e: DraftExercise) => DraftExercise) =>
  edit((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === id ? change(e) : e)) }));

const editSet = (exerciseId: string, setId: string, change: (s: DraftSet) => DraftSet) =>
  editExercise(exerciseId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? change(s) : s)) }));

/** Restores an unfinished workout and wires sensors. Call once at launch. */
export async function loadWorkout(): Promise<void> {
  const [draft, hrData] = await Promise.all([
    readJson<WorkoutDraft>(DRAFT_KEY),
    readJson<HrRecording>(HR_KEY),
  ]);
  if (draft) {
    recorder = new HrRecorder(hrData ?? undefined);
    workout.set({ draft });
    setSimulatedIntensity("strength");
    scheduleRestEnd();
  }
  onHrSample((sample) => {
    const current = workout.get().draft;
    if (!current) return;
    recorder.add(sample, sample.at - current.startedAt);
    if (Date.now() - hrSavedAt > 15_000) persistNow();
  });
  AppState.addEventListener("change", (state) => {
    if (state !== "active" && workout.get().draft) persistNow();
  });
}

// ── Building the draft ───────────────────────────────────────────────────────

const newSet = (type: SetType = "normal"): DraftSet => ({
  id: createId("s"),
  type,
  weight: "",
  amount: "",
  done: false,
});

function draftExercise(
  name: string,
  plan?: { targetSets: number; targetReps: string; restSec?: number },
): DraftExercise {
  const last = lookupHistory(data.get().history, name)?.sessions[0];
  const workingCount = plan?.targetSets ?? Math.max(1, last?.sets.filter(isWorking).length ?? 3);
  const warmups = last?.sets.filter((s) => !isWorking(s)).length ?? 0;
  return {
    id: createId("e"),
    name,
    targetReps: plan?.targetReps ?? null,
    restSec: plan?.restSec ?? DEFAULT_REST_SEC,
    timed: isTimed(name, plan?.targetReps),
    sets: [
      ...Array.from({ length: Math.min(warmups, 5) }, () => newSet("warmup")),
      ...Array.from({ length: Math.min(workingCount, 20) }, () => newSet()),
    ],
  };
}

function isTimed(name: string, targetReps?: string): boolean {
  return exerciseProfile(name).tracking === "duration" || /^\s*\d+(\s*[-–]\s*\d+)?\s*s/i.test(targetReps ?? "");
}

export function startWorkout(routine?: Routine): void {
  recorder = new HrRecorder();
  setSimulatedIntensity("strength");
  commit({
    clientId: createId(),
    title: routine?.name ?? "Strength workout",
    startedAt: Date.now(),
    exercises: routine?.exercises.map((e) => draftExercise(e.name, e)) ?? [],
    rest: null,
  });
  persistNow();
}

export const addExercises = (names: string[]) =>
  edit((d) => ({ ...d, exercises: [...d.exercises, ...names.map((n) => draftExercise(n))].slice(0, 50) }));
export const removeExercise = (id: string) =>
  edit((d) => ({ ...d, exercises: d.exercises.filter((e) => e.id !== id) }));
export const setTitle = (title: string) => edit((d) => ({ ...d, title }));
export const setRestSec = (id: string, restSec: number) => editExercise(id, (e) => ({ ...e, restSec }));
export const setTargetReps = (id: string, targetReps: string) => editExercise(id, (e) => ({ ...e, targetReps }));

export const addSet = (exerciseId: string) =>
  editExercise(exerciseId, (e) => {
    if (e.sets.length >= 50) return e;
    const last = e.sets[e.sets.length - 1];
    // Carry the load just lifted; reps stay open for the target
    return { ...e, sets: [...e.sets, { ...newSet(), weight: last && isWorking(last) && last.done ? last.weight : "" }] };
  });
export const removeSet = (exerciseId: string, setId: string) =>
  editExercise(exerciseId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
export const setSetType = (exerciseId: string, setId: string, type: SetType) =>
  editSet(exerciseId, setId, (s) => ({ ...s, type }));
export const setSetField = (exerciseId: string, setId: string, field: "weight" | "amount", value: string) =>
  editSet(exerciseId, setId, (s) => ({
    ...s,
    [field]: field === "weight" ? cleanDecimal(value) : value.replace(/\D/g, "").slice(0, 4),
  }));

function cleanDecimal(value: string): string {
  const [whole, ...rest] = value.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole.slice(0, 4)}.${rest.join("").slice(0, 2)}` : whole.slice(0, 4);
}

// ── Row model: previous, target and grade per set ────────────────────────────

const num = (s: string): number | null => {
  const n = Number(s);
  return s !== "" && Number.isFinite(n) ? n : null;
};

export function loggedSet(s: DraftSet, timed: boolean): LoggedSet {
  const amount = num(s.amount);
  return {
    type: s.type,
    weightKg: num(s.weight) || null,
    reps: timed ? null : amount,
    durationSec: timed ? amount : null,
  };
}

export interface SetRowModel {
  previous: LoggedSet | null;
  /** Overload target; null for warm-ups, drop sets and lifts without history */
  target: TargetSet | null;
  /** What an empty field logs: the target, or the previous set */
  ghost: { weight: string; amount: string };
  result: SetResult | null;
}

const text = (n: number | null | undefined) => (n ? String(Math.round(n * 100) / 100) : "");

export function exerciseModel(
  e: DraftExercise,
  index: HistoryIndex,
): { history: ExerciseHistory | null; target: OverloadTarget | null; rows: SetRowModel[] } {
  const history = lookupHistory(index, e.name);
  const target = computeTarget(e.name, history, e.targetReps);
  let workingOrdinal = 0;
  let bestSoFar = 0;
  const rows = e.sets.map((s, i): SetRowModel => {
    const previous = previousSet(history?.sessions[0], e.sets, i);
    const scored = s.type === "normal" || s.type === "failure";
    const setTarget = scored ? targetForSet(target, workingOrdinal++) : null;
    const source = setTarget ?? previous;
    const logged = loggedSet(s, e.timed);
    const result = s.done ? gradeSet(logged, setTarget, history, bestSoFar) : null;
    if (s.done && isWorking(s)) {
      bestSoFar = Math.max(bestSoFar, estimate1RM(logged.weightKg ?? 0, logged.reps ?? 0));
    }
    return {
      previous,
      target: setTarget,
      ghost: {
        weight: text(source?.weightKg),
        amount: text(e.timed ? source?.durationSec : source?.reps),
      },
      result,
    };
  });
  return { history, target, rows };
}

const findRow = (exerciseId: string, setId: string) => {
  const e = workout.get().draft?.exercises.find((x) => x.id === exerciseId);
  const i = e?.sets.findIndex((s) => s.id === setId) ?? -1;
  if (!e || i < 0) return null;
  return { e, set: e.sets[i], row: exerciseModel(e, data.get().history).rows[i] };
};

/** Writes the target into one set, or into every open working set of the exercise. */
export function applyTarget(exerciseId: string, setId?: string): void {
  const e = workout.get().draft?.exercises.find((x) => x.id === exerciseId);
  if (!e) return;
  const { rows } = exerciseModel(e, data.get().history);
  haptics.select();
  editExercise(exerciseId, (x) => ({
    ...x,
    sets: x.sets.map((s, i) => {
      if (s.done || (setId && s.id !== setId) || (!setId && !rows[i].target)) return s;
      return { ...s, weight: rows[i].ghost.weight, amount: rows[i].ghost.amount };
    }),
  }));
}

/** Checks a set off (empty fields take the ghost values) or reopens it. */
export function toggleSet(exerciseId: string, setId: string): void {
  const found = findRow(exerciseId, setId);
  if (!found) return;
  const { e, set, row } = found;
  if (set.done) {
    haptics.select();
    editSet(exerciseId, setId, (s) => ({ ...s, done: false }));
    return;
  }
  const filled = { ...set, weight: set.weight || row.ghost.weight, amount: set.amount || row.ghost.amount };
  if (!num(filled.amount)) {
    haptics.error();
    return;
  }
  editSet(exerciseId, setId, () => ({ ...filled, done: true }));
  haptics.success();
  if (e.restSec > 0) startRest(e.restSec);
}

// ── Rest timer ───────────────────────────────────────────────────────────────

function scheduleRestEnd(): void {
  if (restTimer) clearTimeout(restTimer);
  restTimer = null;
  const rest = workout.get().draft?.rest;
  if (!rest) return;
  restTimer = setTimeout(
    () => {
      // JS is suspended in the background; a timer firing late must not buzz
      if (Date.now() - rest.endsAt < 2_000) haptics.warning();
      edit((d) => ({ ...d, rest: null }));
    },
    Math.max(0, rest.endsAt - Date.now()),
  );
}

function setRest(rest: RestTimer | null): void {
  edit((d) => ({ ...d, rest }));
  scheduleRestEnd();
}

export function startRest(seconds: number): void {
  const now = Date.now();
  setRest({ startedAt: now, endsAt: now + seconds * 1000 });
}

export function adjustRest(deltaSec: number): void {
  const rest = workout.get().draft?.rest;
  if (!rest) return;
  haptics.select();
  const endsAt = rest.endsAt + deltaSec * 1000;
  setRest(endsAt <= Date.now() ? null : { ...rest, endsAt });
}

export function skipRest(): void {
  haptics.select();
  setRest(null);
}

// ── Totals and finishing ─────────────────────────────────────────────────────

/** Same totals the server stores: every checked set counts toward volume. */
export function draftTotals(d: WorkoutDraft): { volumeKg: number; workingSets: number; done: number; open: number } {
  let volumeKg = 0;
  let workingSets = 0;
  let done = 0;
  let open = 0;
  for (const e of d.exercises) {
    for (const s of e.sets) {
      if (!s.done) {
        open += 1;
        continue;
      }
      done += 1;
      if (isWorking(s)) workingSets += 1;
      const l = loggedSet(s, e.timed);
      volumeKg += (l.weightKg ?? 0) * (l.reps ?? 0);
    }
  }
  return { volumeKg: Math.round(volumeKg), workingSets, done, open };
}

function summarize(d: WorkoutDraft, durationMin: number, strain: number, includeHr: boolean): WorkoutSummary {
  const { history, historyComplete } = data.get();
  const totals = draftTotals(d);
  return {
    title: d.title,
    durationMin: storedDurationMin(durationMin),
    volumeKg: totals.volumeKg,
    workingSets: totals.workingSets,
    avgHr: includeHr ? recorder.avg : null,
    simulatedHrDropped: !includeHr && recorder.avg !== null,
    strain,
    lifts: d.exercises.flatMap((e) => {
      const { rows, target } = exerciseModel(e, history);
      const done = e.sets
        .map((s, i) => ({ logged: loggedSet(s, e.timed), row: rows[i], done: s.done && isWorking(s) }))
        .filter((x) => x.done);
      if (done.length === 0) return [];
      const best = done.reduce((a, b) => ((b.row.result?.e1rm ?? 0) > (a.row.result?.e1rm ?? 0) ? b : a));
      const e1rm = best.row.result?.e1rm ?? null;
      return [
        {
          name: e.name,
          bestSet: best.logged,
          e1rm,
          e1rmDelta: e1rm && target?.lastE1rm ? Math.round((e1rm - target.lastE1rm) * 10) / 10 : null,
          hit: done.filter((x) => x.row.result?.hitTarget).length,
          targeted: done.filter((x) => x.row.target).length,
          pr: historyComplete && done.some((x) => x.row.result?.outcome === "pr"),
        },
      ];
    }),
  };
}

/** Saves the workout on this phone and queues the upload. Throws if it could not be stored. */
export async function finishWorkout(): Promise<void> {
  const { draft } = workout.get();
  if (!draft) return;
  // Simulated readings are fine in Demo Mode but must never enter a real health record
  const includeHr = recorder.source !== "simulator" || currentMode() === "demo";
  const endedAt = Date.now();
  const payload = buildWorkoutPayload({
    clientId: draft.clientId,
    activityType: "weightlifting",
    title: draft.title,
    startedAt: draft.startedAt,
    endedAt,
    activeMs: endedAt - draft.startedAt,
    hr: recorder,
    includeHr,
    exercises: draft.exercises.map((e) => ({
      title: e.name,
      sets: e.sets
        .filter((s) => s.done)
        .map((s) => {
          const l = loggedSet(s, e.timed);
          return { type: s.type, weightKg: l.weightKg, reps: l.reps, durationSec: l.durationSec ?? undefined };
        }),
    })),
  });
  const strain = computeStrain({
    activityType: "weightlifting",
    durationMin: storedDurationMin(payload.durationMin),
    zones: payload.hrZones ?? null,
    workingSets: draftTotals(draft).workingSets,
  });
  // Graded before submitting, or the workout would be compared with itself
  const summary = summarize(draft, payload.durationMin, strain, includeHr);
  await submitWorkout(payload);
  workout.set({ summary });
  discardWorkout();
}

export function discardWorkout(): void {
  workout.set({ draft: null });
  recorder = new HrRecorder();
  setSimulatedIntensity("rest");
  scheduleRestEnd();
  persistNow();
}
