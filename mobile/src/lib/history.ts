import { estimate1RM, exerciseKey } from "./exercises";
import type { SetType, WorkoutExercise } from "./types";

export interface LoggedSet {
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
}

export interface ExerciseSession {
  workoutId: string;
  startedAt: string;
  date: string;
  sets: LoggedSet[];
}

export interface ExerciseHistory {
  /** Title as it was last logged */
  title: string;
  /** Newest first, at most MAX_SESSIONS */
  sessions: ExerciseSession[];
  /** Best Epley e1RM over everything seen, 0 when no weighted set was logged */
  bestE1rm: number;
}

export type HistoryIndex = Record<string, ExerciseHistory>;

/** The parts of a workout the index needs; both server workouts and queued ones fit. */
export interface HistoryWorkout {
  id: string;
  startedAt: string;
  date: string;
  exercises: WorkoutExercise[] | { title: string; sets: Partial<LoggedSet>[] }[];
}

const MAX_SESSIONS = 6;

export const isWorking = (s: { type: SetType }) => s.type !== "warmup";

export function bestE1rmOf(sets: LoggedSet[]): number {
  return sets.reduce(
    (best, s) => (isWorking(s) ? Math.max(best, estimate1RM(s.weightKg ?? 0, s.reps ?? 0)) : best),
    0,
  );
}

/** Adds workouts to an index without mutating it. Re-adding a workout replaces its session. */
export function mergeHistory(index: HistoryIndex, workouts: HistoryWorkout[]): HistoryIndex {
  const next: HistoryIndex = { ...index };
  for (const w of workouts) {
    const byKey = new Map<string, { title: string; sets: LoggedSet[] }>();
    for (const ex of w.exercises) {
      const key = exerciseKey(ex.title);
      const sets = (ex.sets as Partial<LoggedSet>[]).map((s) => ({
        type: s.type ?? "normal",
        weightKg: s.weightKg ?? null,
        reps: s.reps ?? null,
        durationSec: s.durationSec ?? null,
      }));
      const seen = byKey.get(key);
      if (seen) seen.sets.push(...sets);
      else byKey.set(key, { title: ex.title, sets });
    }
    for (const [key, { title, sets }] of byKey) {
      if (sets.length === 0) continue;
      const prior = next[key];
      const session: ExerciseSession = { workoutId: w.id, startedAt: w.startedAt, date: w.date, sets };
      const sessions = [session, ...(prior?.sessions ?? []).filter((s) => s.workoutId !== w.id)]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, MAX_SESSIONS);
      next[key] = {
        title: sessions[0].workoutId === w.id ? title : prior!.title,
        sessions,
        bestE1rm: Math.max(prior?.bestE1rm ?? 0, bestE1rmOf(sets)),
      };
    }
  }
  return next;
}

export function lookupHistory(index: HistoryIndex, name: string): ExerciseHistory | null {
  return index[exerciseKey(name)] ?? null;
}

/**
 * The matching set of the previous session: warm-ups line up with warm-ups and working sets
 * with working sets, by position.
 */
export function previousSet(
  session: ExerciseSession | undefined,
  sets: { type: SetType }[],
  position: number,
): LoggedSet | null {
  if (!session) return null;
  const working = isWorking(sets[position]);
  const ordinal = sets.slice(0, position).filter((s) => isWorking(s) === working).length;
  return session.sets.filter((s) => isWorking(s) === working)[ordinal] ?? null;
}

const trim = (n: number) => String(Math.round(n * 100) / 100);

export function formatKg(n: number): string {
  return trim(n);
}

export function formatSet(s: { weightKg: number | null; reps: number | null; durationSec: number | null }): string {
  if (s.reps === null && s.durationSec !== null) {
    return s.weightKg ? `${trim(s.weightKg)} × ${Math.round(s.durationSec)}s` : `${Math.round(s.durationSec)}s`;
  }
  return `${s.weightKg ? trim(s.weightKg) : "BW"} × ${s.reps ?? 0}`;
}
