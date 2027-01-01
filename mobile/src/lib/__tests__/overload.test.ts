import { describe, expect, it } from "vitest";
import { EXERCISES, exerciseKey, findExercise, MUSCLE_GROUPS, searchExercises } from "../exercises";
import { lookupHistory, mergeHistory, previousSet } from "../history";
import { computeTarget, gradeSet, loadIncrement, meetsTarget, parseRepRange, targetForSet } from "../overload";
import { STARTER_ROUTINES } from "../starter-routines";
import type { SetType } from "../types";

type S = [weight: number | null, reps: number, type?: SetType];
const session = (id: string, date: string, title: string, sets: S[]) => ({
  id,
  date,
  startedAt: `${date}T10:00:00.000Z`,
  exercises: [{ title, sets: sets.map(([weightKg, reps, type = "normal" as SetType]) => ({ type, weightKg, reps })) }],
});
const historyOf = (title: string, ...sessions: S[][]) =>
  lookupHistory(
    mergeHistory({}, sessions.map((s, i) => session(`w${i}`, `2026-12-${String(20 - i).padStart(2, "0")}`, title, s))),
    title,
  );

describe("rep ranges", () => {
  it("parses routine targets", () => {
    expect(parseRepRange("5-8")).toEqual({ lo: 5, hi: 8, unit: "reps" });
    expect(parseRepRange("8–12")).toEqual({ lo: 8, hi: 12, unit: "reps" });
    expect(parseRepRange("10")).toEqual({ lo: 10, hi: 10, unit: "reps" });
    expect(parseRepRange("12+")).toEqual({ lo: 12, hi: 12, unit: "reps" });
    expect(parseRepRange("45s")).toEqual({ lo: 45, hi: 45, unit: "sec" });
    expect(parseRepRange("30-60s")).toEqual({ lo: 30, hi: 60, unit: "sec" });
    expect(parseRepRange("AMRAP")).toBeNull();
  });

  it("reads past a leading set count and a trailing unit", () => {
    for (const text of ["3 x 8-12", "3x8-12", "3 × 8–12", "3 sets of 8-12", "8 to 12 reps", "8-12 each side"]) {
      expect(parseRepRange(text), text).toEqual({ lo: 8, hi: 12, unit: "reps" });
    }
    expect(parseRepRange("3 x 30-60s")).toEqual({ lo: 30, hi: 60, unit: "sec" });
    expect(parseRepRange("3 x AMRAP")).toBeNull();
    expect(parseRepRange("5 min")).toBeNull();
    expect(parseRepRange("")).toBeNull();
    expect(parseRepRange(undefined)).toBeNull();
  });
});

describe("double progression", () => {
  it("adds load at the bottom of the range once every set reached the top", () => {
    const t = computeTarget("Barbell Bench Press", historyOf("Barbell Bench Press", [[50, 8, "warmup"], [80, 8], [80, 8], [80, 8]]), "5-8")!;
    expect(t).toMatchObject({ kind: "add_load", headline: "82.5 kg × 5", incrementKg: 2.5, lastE1rm: 101.3, e1rm: 96.3, e1rmDelta: -5 });
  });

  it("adds a rep at the same weight otherwise, capped at the top of the range", () => {
    const t = computeTarget("Barbell Back Squat", historyOf("Barbell Back Squat", [[100, 6], [100, 6], [100, 5]]), "5-8")!;
    expect(t).toMatchObject({ kind: "add_reps", headline: "100 kg × 7, 7, 6", e1rmDelta: 3.3 });
    const capped = computeTarget("Barbell Back Squat", historyOf("Barbell Back Squat", [[100, 8], [100, 8], [100, 7]]), "5-8")!;
    expect(capped).toMatchObject({ kind: "add_reps", headline: "100 kg × 8", e1rmDelta: 0 });
  });

  it("uses load steps by equipment and body part", () => {
    expect(loadIncrement("Barbell Bench Press")).toBe(2.5);
    expect(loadIncrement("Leg Press")).toBe(2.5);
    expect(loadIncrement("Lying Leg Curl")).toBe(2.5);
    expect(loadIncrement("Incline Dumbbell Press")).toBe(2);
    expect(loadIncrement("Lateral Raise")).toBe(2);
    expect(loadIncrement("Triceps Pushdown")).toBe(1.25);
    expect(loadIncrement("Hammer Curl (Dumbbell)")).toBe(2);
  });

  it("keeps quarter-kilo loads exact", () => {
    const t = computeTarget("Triceps Pushdown", historyOf("Triceps Pushdown", [[20, 15], [20, 15]]), "10-15")!;
    expect(t.sets[0].weightKg).toBe(21.25);
    expect(t.headline).toBe("21.25 kg × 10");
  });

  it("judges top-weight straight sets, ignoring warm-ups, back-offs and drop sets", () => {
    const t = computeTarget(
      "Barbell Bench Press",
      historyOf("Barbell Bench Press", [[60, 3, "warmup"], [90, 8], [80, 6], [60, 4, "dropset"]]),
      "5-8",
    )!;
    expect(t.headline).toBe("92.5 kg × 5");
  });

  it("adds reps to bodyweight work and load to weighted pull-ups", () => {
    expect(computeTarget("Push-Up", historyOf("Push-Up", [[null, 15], [null, 15]]), "10-15")?.headline).toBe("16 reps");
    expect(computeTarget("Pull-Up", historyOf("Pull-Up", [[null, 8], [null, 8]]), "5-8")?.headline).toBe("2.5 kg × 5");
  });

  it("extends timed holds", () => {
    const index = mergeHistory({}, [
      { id: "w", date: "2026-12-20", startedAt: "2026-12-20T10:00:00Z", exercises: [{ title: "Plank", sets: [{ durationSec: 45 }, { durationSec: 40 }] }] },
    ]);
    expect(computeTarget("Plank", lookupHistory(index, "Plank"), "45s")).toMatchObject({ kind: "add_time", headline: "50, 45 s", e1rm: null });
  });

  it("counts sessions without progress", () => {
    const flat: S[] = [[80, 6], [80, 6]];
    expect(computeTarget("Barbell Row", historyOf("Barbell Row", flat, flat, flat), "5-8")?.stalledSessions).toBe(3);
    expect(computeTarget("Barbell Row", historyOf("Barbell Row", [[80, 7], [80, 6]], flat), "5-8")?.stalledSessions).toBe(1);
  });

  it("ignores warm-up-only sessions when it counts them", () => {
    const flat: S[] = [[80, 6], [80, 6]];
    const warmup: S[] = [[40, 8, "warmup"]];
    const stalled = (...s: S[][]) => computeTarget("Barbell Row", historyOf("Barbell Row", ...s), "5-8")?.stalledSessions;
    expect(stalled(warmup, flat, warmup, flat)).toBe(2);
    expect(stalled([[80, 7], [80, 6]], warmup, flat)).toBe(1);
  });

  it("gives no target without history or with warm-ups only", () => {
    expect(computeTarget("Barbell Row", null, "5-8")).toBeNull();
    expect(computeTarget("Barbell Row", historyOf("Barbell Row", [[40, 8, "warmup"]]), "5-8")).toBeNull();
  });

  it("reuses the last target for extra sets", () => {
    const t = computeTarget("Barbell Row", historyOf("Barbell Row", [[80, 7], [80, 6]]), "5-8");
    expect([0, 1, 2, 5].map((i) => targetForSet(t, i)?.reps)).toEqual([8, 7, 7, 7]);
  });
});

describe("grading a logged set", () => {
  const history = historyOf("Barbell Bench Press", [[80, 8], [80, 8]], [[90, 6]]); // last 101.3, record 108
  const target = computeTarget("Barbell Bench Press", history, "5-8"); // 82.5 × 5
  const set = (weightKg: number, reps: number, type: SetType = "normal") => ({ type, weightKg, reps, durationSec: null });
  const grade = (s: ReturnType<typeof set>, best = 0) => gradeSet(s, targetForSet(target, 0), history, best);

  it("marks a target hit even when e1RM is below last time", () => {
    expect(grade(set(82.5, 5))).toEqual({ outcome: "target", hitTarget: true, e1rm: 96.3 });
  });
  it("separates beating last session from an all-time record", () => {
    expect(grade(set(80, 9))).toMatchObject({ outcome: "beats_last", hitTarget: false });
    expect(grade(set(90, 7))).toMatchObject({ outcome: "pr", hitTarget: true });
  });
  it("needs later sets to beat earlier ones of the same session for a PR", () => {
    expect(grade(set(90, 7), 111).outcome).toBe("target");
  });
  it("never grades warm-ups, and never claims a PR on a first session", () => {
    expect(grade(set(200, 5, "warmup")).outcome).toBeNull();
    expect(gradeSet(set(100, 5), null, null, 0).outcome).toBeNull();
  });
  it("does not count a drop set toward the target", () => {
    expect(meetsTarget(set(100, 10, "dropset"), targetForSet(target, 0))).toBe(false);
  });
});

describe("history", () => {
  it("links titles from other loggers to library names", () => {
    expect(exerciseKey("Bench Press (Barbell)")).toBe(exerciseKey("Barbell Bench Press"));
    expect(exerciseKey("Squat (Barbell)")).toBe(exerciseKey("Barbell Back Squat"));
    expect(exerciseKey("Bench Press (Dumbbell)")).not.toBe(exerciseKey("Barbell Bench Press"));
  });

  it("replaces a workout that is merged twice and leaves the input untouched", () => {
    const w = session("w1", "2026-12-20", "Barbell Row", [[80, 8]]);
    const once = mergeHistory({}, [w]);
    const twice = mergeHistory(once, [w]);
    expect(lookupHistory(twice, "Barbell Row")?.sessions).toHaveLength(1);
    mergeHistory(once, [session("w2", "2026-12-21", "Barbell Row", [[90, 8]])]);
    expect(lookupHistory(once, "Barbell Row")?.bestE1rm).toBe(101.3);
  });

  it("aligns warm-ups with warm-ups and working sets with working sets", () => {
    const h = historyOf("Barbell Row", [[40, 10, "warmup"], [80, 8], [80, 7]])!;
    const now = [{ type: "normal" as const }, { type: "warmup" as const }, { type: "normal" as const }, { type: "normal" as const }];
    expect(now.map((_, i) => previousSet(h.sessions[0], now, i)?.reps ?? null)).toEqual([8, 10, 7, null]);
  });
});

describe("exercise library", () => {
  it("has 60+ distinct exercises covering every group and every starter routine", () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(EXERCISES.map((e) => exerciseKey(e.name))).size).toBe(EXERCISES.length);
    for (const g of MUSCLE_GROUPS) expect(EXERCISES.filter((e) => e.group === g).length).toBeGreaterThanOrEqual(8);
    for (const r of STARTER_ROUTINES) for (const e of r.exercises) expect(findExercise(e.name), e.name).not.toBeNull();
  });
  it("searches by name, muscle and equipment", () => {
    expect(searchExercises("pull up", null).map((e) => e.name)).toContain("Pull-Up");
    expect(searchExercises("biceps", "Arms").length).toBeGreaterThan(3);
    expect(searchExercises("cable triceps", null).map((e) => e.name)).toContain("Triceps Pushdown");
    expect(searchExercises("zzz", null)).toEqual([]);
  });
});
