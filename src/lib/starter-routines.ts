import type { WorkoutRoutine } from "@/types/health";

/** Default routines stored when a user has none. Exercise names match common Hevy titles. */
export const STARTER_ROUTINES: Omit<WorkoutRoutine, "updatedAt">[] = [
  {
    id: "routine_upper_a",
    name: "Upper A",
    notes: "Push / pull strength. Leave 1–2 reps in reserve on the main lifts.",
    exercises: [
      { name: "Barbell Bench Press", muscleGroup: "Chest", targetSets: 4, targetReps: "5-8", restSec: 180 },
      { name: "Weighted Pull-Up", muscleGroup: "Lats", targetSets: 4, targetReps: "5-8", restSec: 180 },
      { name: "Overhead Press", muscleGroup: "Shoulders", targetSets: 3, targetReps: "6-10", restSec: 120 },
      { name: "Chest-Supported Row", muscleGroup: "Upper back", targetSets: 3, targetReps: "8-12", restSec: 120 },
      { name: "Lateral Raise", muscleGroup: "Shoulders", targetSets: 3, targetReps: "12-15", restSec: 60 },
      { name: "Triceps Pushdown", muscleGroup: "Triceps", targetSets: 3, targetReps: "10-15", restSec: 60 },
    ],
  },
  {
    id: "routine_lower_a",
    name: "Lower A",
    notes: "Squat focus with hinge and calf work.",
    exercises: [
      { name: "Barbell Back Squat", muscleGroup: "Quads", targetSets: 4, targetReps: "5-8", restSec: 180 },
      { name: "Romanian Deadlift", muscleGroup: "Hamstrings", targetSets: 3, targetReps: "6-10", restSec: 150 },
      { name: "Bulgarian Split Squat", muscleGroup: "Quads", targetSets: 3, targetReps: "8-12", restSec: 90 },
      { name: "Lying Leg Curl", muscleGroup: "Hamstrings", targetSets: 3, targetReps: "10-15", restSec: 90 },
      { name: "Standing Calf Raise", muscleGroup: "Calves", targetSets: 4, targetReps: "10-15", restSec: 60 },
    ],
  },
  {
    id: "routine_full_body",
    name: "Full Body",
    notes: "One session covering every major movement pattern.",
    exercises: [
      { name: "Barbell Back Squat", muscleGroup: "Quads", targetSets: 3, targetReps: "6-8", restSec: 180 },
      { name: "Barbell Bench Press", muscleGroup: "Chest", targetSets: 3, targetReps: "6-8", restSec: 150 },
      { name: "Chest-Supported Row", muscleGroup: "Upper back", targetSets: 3, targetReps: "8-12", restSec: 120 },
      { name: "Romanian Deadlift", muscleGroup: "Hamstrings", targetSets: 3, targetReps: "8-10", restSec: 150 },
      { name: "Plank", muscleGroup: "Core", targetSets: 3, targetReps: "45s", restSec: 60 },
    ],
  },
];
