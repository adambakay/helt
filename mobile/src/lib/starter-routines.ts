import type { Routine } from "./types";

const e = (name: string, muscleGroup: string, targetSets: number, targetReps: string, restSec: number) => ({
  name,
  muscleGroup,
  targetSets,
  targetReps,
  restSec,
});

/** Same starters the server seeds. Shown before the first sync and in Demo Mode. */
export const STARTER_ROUTINES: Routine[] = [
  {
    id: "routine_upper_a",
    name: "Upper A",
    notes: "Push / pull strength. Leave 1–2 reps in reserve on the main lifts.",
    updatedAt: "",
    exercises: [
      e("Barbell Bench Press", "Chest", 4, "5-8", 180),
      e("Weighted Pull-Up", "Lats", 4, "5-8", 180),
      e("Overhead Press", "Shoulders", 3, "6-10", 120),
      e("Chest-Supported Row", "Upper back", 3, "8-12", 120),
      e("Lateral Raise", "Shoulders", 3, "12-15", 60),
      e("Triceps Pushdown", "Triceps", 3, "10-15", 60),
    ],
  },
  {
    id: "routine_lower_a",
    name: "Lower A",
    notes: "Squat focus with hinge and calf work.",
    updatedAt: "",
    exercises: [
      e("Barbell Back Squat", "Quads", 4, "5-8", 180),
      e("Romanian Deadlift", "Hamstrings", 3, "6-10", 150),
      e("Bulgarian Split Squat", "Quads", 3, "8-12", 90),
      e("Lying Leg Curl", "Hamstrings", 3, "10-15", 90),
      e("Standing Calf Raise", "Calves", 4, "10-15", 60),
    ],
  },
  {
    id: "routine_full_body",
    name: "Full Body",
    notes: "One session covering every major movement pattern.",
    updatedAt: "",
    exercises: [
      e("Barbell Back Squat", "Quads", 3, "6-8", 180),
      e("Barbell Bench Press", "Chest", 3, "6-8", 150),
      e("Chest-Supported Row", "Upper back", 3, "8-12", 120),
      e("Romanian Deadlift", "Hamstrings", 3, "8-10", 150),
      e("Plank", "Core", 3, "45s", 60),
    ],
  },
];
