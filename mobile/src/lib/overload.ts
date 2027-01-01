import { estimate1RM, exerciseProfile } from "./exercises";
import { bestE1rmOf, type ExerciseHistory, type ExerciseSession, formatKg, type LoggedSet } from "./history";

/**
 * Double progression. Work up through a rep range at a fixed load; once every top-weight
 * working set reaches the top of the range, add the smallest sensible load and restart at the
 * bottom of the range.
 */
export interface RepRange {
  lo: number;
  hi: number;
  unit: "reps" | "sec";
}

export interface TargetSet {
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
}

export interface OverloadTarget {
  kind: "add_load" | "add_reps" | "add_time";
  /** One per top-weight set of the last session; later sets reuse the final entry */
  sets: TargetSet[];
  /** "82.5 kg × 5" */
  headline: string;
  reason: string;
  range: RepRange;
  incrementKg: number | null;
  /** e1RM of the best target set and its change against the last session's best */
  e1rm: number | null;
  e1rmDelta: number | null;
  lastE1rm: number | null;
  lastDate: string;
  /** Sessions in a row, including the last, without more load or reps */
  stalledSessions: number;
}

/** [sets x] low [- high] [+] [unit] [each side], matched against the whole text */
const REP_RANGE =
  /^(?:\d{1,2}\s*(?:[x×]|sets?(?:\s+of)?)\s*)?(\d{1,4})(?:\s*(?:[-–—]|to)\s*(\d{1,4}))?\s*\+?\s*(?:(s|secs?|seconds?)|reps?)?(?:\s*(?:\/|each|per)\s*(?:side|leg|arm))?$/i;

/**
 * Parses "5-8", "10", "45s", "30–60s", "12+", "3 x 8-12". Returns null for open targets like
 * "AMRAP" and for anything it does not fully understand.
 */
export function parseRepRange(text: string | undefined | null): RepRange | null {
  const m = text?.trim().match(REP_RANGE);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (a < 1 || b < 1) return null;
  return { lo: Math.min(a, b), hi: Math.max(a, b), unit: m[3] ? "sec" : "reps" };
}

/** Range used when neither the routine nor the user set one. */
export function defaultRange(name: string): RepRange {
  const p = exerciseProfile(name);
  if (p.tracking === "duration") return { lo: 30, hi: 60, unit: "sec" };
  if (!p.compound) return { lo: 10, hi: 15, unit: "reps" };
  return p.equipment === "Barbell" ? { lo: 5, hi: 8, unit: "reps" } : { lo: 8, hi: 12, unit: "reps" };
}

export function formatRange(r: RepRange): string {
  const span = r.lo === r.hi ? `${r.lo}` : `${r.lo}-${r.hi}`;
  return r.unit === "sec" ? `${span}s` : span;
}

/**
 * Smallest load step: 2 kg for dumbbells, 4 kg for kettlebells, 1.25 kg for upper-body cable
 * and machine isolation, 2.5 kg for barbells, lower-body work and everything else.
 */
export function loadIncrement(name: string): number {
  const p = exerciseProfile(name);
  if (p.equipment === "Dumbbell") return 2;
  if (p.equipment === "Kettlebell") return 4;
  if (p.equipment === "Barbell" || p.lowerBody) return 2.5;
  return p.compound ? 2.5 : 1.25;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Sets that decide progression: straight and failure sets. Warm-ups and drop sets do not. */
const scoredSets = (session: ExerciseSession): LoggedSet[] =>
  session.sets.filter((s) => s.type === "normal" || s.type === "failure");

function topSets(sets: LoggedSet[]): { weight: number; sets: LoggedSet[] } {
  const withReps = sets.filter((s) => (s.reps ?? 0) > 0);
  const weight = withReps.reduce((w, s) => Math.max(w, s.weightKg ?? 0), 0);
  return { weight, sets: withReps.filter((s) => (s.weightKg ?? 0) === weight) };
}

/** Comparable score of a session: load first, then total reps (or seconds) at that load. */
function performance(session: ExerciseSession): [number, number] {
  const scored = scoredSets(session);
  const top = topSets(scored);
  if (top.sets.length > 0) return [top.weight, top.sets.reduce((n, s) => n + s.reps!, 0)];
  return [0, scored.reduce((best, s) => Math.max(best, s.durationSec ?? 0), 0)];
}

/** Sessions in a row without progress. Warm-up-only sessions say nothing about it either way. */
function countStalled(all: ExerciseSession[]): number {
  const sessions = all.filter((s) => scoredSets(s).length > 0);
  let stalled = 1;
  for (let i = 0; i + 1 < sessions.length; i++) {
    const [load, work] = performance(sessions[i]);
    const [prevLoad, prevWork] = performance(sessions[i + 1]);
    if (load > prevLoad || (load === prevLoad && work > prevWork)) break;
    stalled += 1;
  }
  return stalled;
}

const list = (values: number[]) =>
  values.every((v) => v === values[0]) ? `${values[0]}` : values.join(", ");

export function computeTarget(
  name: string,
  history: ExerciseHistory | null,
  targetReps?: string | null,
): OverloadTarget | null {
  const last = history?.sessions.find((s) => scoredSets(s).length > 0);
  if (!history || !last) return null;
  const scored = scoredSets(last);
  const profile = exerciseProfile(name);
  const parsed = parseRepRange(targetReps);
  const base = { lastDate: last.date, stalledSessions: countStalled(history.sessions) };

  const top = topSets(scored);
  if (top.sets.length === 0) {
    const holds = scored.filter((s) => (s.durationSec ?? 0) > 0);
    if (holds.length === 0) return null;
    const range = parsed?.unit === "sec" ? parsed : defaultRange("Plank");
    const sets = holds.map((s) => ({
      weightKg: s.weightKg,
      reps: null,
      durationSec: Math.round(s.durationSec!) + 5,
    }));
    return {
      ...base,
      kind: "add_time",
      sets,
      headline: `${list(sets.map((s) => s.durationSec!))} s`,
      reason: "Add 5 s to each hold",
      range,
      incrementKg: null,
      e1rm: null,
      e1rmDelta: null,
      lastE1rm: null,
    };
  }

  const fallback = defaultRange(name);
  const range =
    parsed?.unit === "reps" ? parsed : fallback.unit === "reps" ? fallback : { lo: 8, hi: 12, unit: "reps" as const };
  const reps = top.sets.map((s) => s.reps!);
  const reachedTop = reps.every((r) => r >= range.hi);
  const canLoad = profile.tracking !== "bodyweight" || top.weight > 0;
  const lastE1rm = bestE1rmOf(scored) || null;

  let kind: OverloadTarget["kind"];
  let weight = top.weight;
  let targets: number[];
  let reason: string;
  let incrementKg: number | null = null;

  if (reachedTop && canLoad) {
    kind = "add_load";
    incrementKg = loadIncrement(name);
    weight = round2(top.weight + incrementKg);
    targets = reps.map(() => range.lo);
    reason = `${reps.length === 1 ? "Top set" : `All ${reps.length} sets`} reached ${range.hi} reps. Add ${formatKg(incrementKg)} kg, restart at ${range.lo}`;
  } else if (reachedTop) {
    kind = "add_reps";
    targets = reps.map((r) => r + 1);
    reason = `Top of ${formatRange(range)} reached. Add 1 rep per set`;
  } else {
    kind = "add_reps";
    targets = reps.map((r) => (r >= range.hi ? r : r + 1));
    reason = canLoad
      ? `Add 1 rep per set, up to ${range.hi}, then ${formatKg(round2(top.weight + loadIncrement(name)))} kg`
      : `Add 1 rep per set, up to ${range.hi}`;
  }

  const weightKg = weight > 0 ? weight : null;
  const e1rm = weightKg ? estimate1RM(weightKg, Math.max(...targets)) : null;
  return {
    ...base,
    kind,
    sets: targets.map((r) => ({ weightKg, reps: r, durationSec: null })),
    headline: weightKg ? `${formatKg(weightKg)} kg × ${list(targets)}` : `${list(targets)} reps`,
    reason,
    range,
    incrementKg,
    e1rm,
    e1rmDelta: e1rm !== null && lastE1rm !== null ? Math.round((e1rm - lastE1rm) * 10) / 10 : null,
    lastE1rm,
  };
}

/** Target for the nth working set (0-based). */
export function targetForSet(target: OverloadTarget | null, workingOrdinal: number): TargetSet | null {
  if (!target) return null;
  return target.sets[Math.min(workingOrdinal, target.sets.length - 1)] ?? null;
}

export function meetsTarget(set: LoggedSet, target: TargetSet | null): boolean {
  if (!target || set.type === "warmup" || set.type === "dropset") return false;
  if ((set.weightKg ?? 0) < (target.weightKg ?? 0)) return false;
  return target.durationSec !== null
    ? (set.durationSec ?? 0) >= target.durationSec
    : (set.reps ?? 0) >= (target.reps ?? Infinity);
}

export type SetOutcome = "pr" | "target" | "beats_last" | null;

export interface SetResult {
  outcome: SetOutcome;
  hitTarget: boolean;
  e1rm: number | null;
}

/**
 * Grades one logged set.
 * - `pr`: beats the best e1RM on record, including earlier sets of this session
 * - `target`: meets the overload target for its position
 * - `beats_last`: beats the best e1RM of the previous session
 */
export function gradeSet(
  set: LoggedSet,
  target: TargetSet | null,
  history: ExerciseHistory | null,
  bestEarlierThisSession: number,
): SetResult {
  if (set.type === "warmup") return { outcome: null, hitTarget: false, e1rm: null };
  const e1rm = estimate1RM(set.weightKg ?? 0, set.reps ?? 0) || null;
  const hitTarget = meetsTarget(set, target);
  const record = history?.bestE1rm ?? 0;
  const lastBest = history?.sessions[0] ? bestE1rmOf(history.sessions[0].sets) : 0;
  let outcome: SetOutcome = null;
  if (e1rm && record > 0 && e1rm > Math.max(record, bestEarlierThisSession)) outcome = "pr";
  else if (hitTarget) outcome = "target";
  else if (e1rm && lastBest > 0 && e1rm > lastBest) outcome = "beats_last";
  return { outcome, hitTarget, e1rm };
}
