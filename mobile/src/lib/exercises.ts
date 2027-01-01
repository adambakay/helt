export type MuscleGroup =
  | "Chest"
  | "Back"
  | "Quads"
  | "Hamstrings/Glutes"
  | "Shoulders"
  | "Arms"
  | "Core";

export type Equipment = "Barbell" | "Dumbbell" | "Cable" | "Machine" | "Bodyweight" | "Kettlebell";

/** What a set of this exercise records */
export type Tracking = "weight" | "bodyweight" | "duration";

export interface Exercise {
  name: string;
  group: MuscleGroup;
  primary: string;
  secondary: string[];
  equipment: Equipment;
  compound: boolean;
  tracking: Tracking;
}

const ex = (
  name: string,
  group: MuscleGroup,
  primary: string,
  secondary: string,
  equipment: Equipment,
  compound: boolean,
  tracking: Tracking = "weight",
): Exercise => ({
  name,
  group,
  primary,
  secondary: secondary ? secondary.split(", ") : [],
  equipment,
  compound,
  tracking,
});

const C = true; // compound
const I = false; // isolation

export const EXERCISES: Exercise[] = [
  // Chest
  ex("Barbell Bench Press", "Chest", "Chest", "Triceps, Front delts", "Barbell", C),
  ex("Incline Barbell Bench Press", "Chest", "Upper chest", "Front delts, Triceps", "Barbell", C),
  ex("Close-Grip Bench Press", "Chest", "Triceps", "Chest, Front delts", "Barbell", C),
  ex("Dumbbell Bench Press", "Chest", "Chest", "Triceps, Front delts", "Dumbbell", C),
  ex("Incline Dumbbell Press", "Chest", "Upper chest", "Front delts, Triceps", "Dumbbell", C),
  ex("Dumbbell Fly", "Chest", "Chest", "Front delts", "Dumbbell", I),
  ex("Cable Fly", "Chest", "Chest", "Front delts", "Cable", I),
  ex("Pec Deck", "Chest", "Chest", "Front delts", "Machine", I),
  ex("Machine Chest Press", "Chest", "Chest", "Triceps, Front delts", "Machine", C),
  ex("Chest Dip", "Chest", "Lower chest", "Triceps, Front delts", "Bodyweight", C),
  ex("Push-Up", "Chest", "Chest", "Triceps, Core", "Bodyweight", C, "bodyweight"),
  // Back
  ex("Deadlift", "Back", "Lower back", "Glutes, Hamstrings, Traps", "Barbell", C),
  ex("Barbell Row", "Back", "Upper back", "Lats, Biceps", "Barbell", C),
  ex("Pendlay Row", "Back", "Upper back", "Lats, Biceps", "Barbell", C),
  ex("T-Bar Row", "Back", "Upper back", "Lats, Biceps", "Barbell", C),
  ex("Dumbbell Row", "Back", "Lats", "Upper back, Biceps", "Dumbbell", C),
  ex("Chest-Supported Row", "Back", "Upper back", "Lats, Rear delts", "Dumbbell", C),
  ex("Seated Cable Row", "Back", "Upper back", "Lats, Biceps", "Cable", C),
  ex("Lat Pulldown", "Back", "Lats", "Biceps, Upper back", "Cable", C),
  ex("Straight-Arm Pulldown", "Back", "Lats", "Triceps", "Cable", I),
  ex("Pull-Up", "Back", "Lats", "Biceps, Upper back", "Bodyweight", C),
  ex("Chin-Up", "Back", "Lats", "Biceps", "Bodyweight", C),
  ex("Weighted Pull-Up", "Back", "Lats", "Biceps, Upper back", "Bodyweight", C),
  ex("Barbell Shrug", "Back", "Traps", "Forearms", "Barbell", I),
  ex("Back Extension", "Back", "Lower back", "Glutes, Hamstrings", "Bodyweight", I, "bodyweight"),
  // Quads
  ex("Barbell Back Squat", "Quads", "Quads", "Glutes, Lower back", "Barbell", C),
  ex("Front Squat", "Quads", "Quads", "Glutes, Core", "Barbell", C),
  ex("Hack Squat", "Quads", "Quads", "Glutes", "Machine", C),
  ex("Leg Press", "Quads", "Quads", "Glutes, Hamstrings", "Machine", C),
  ex("Bulgarian Split Squat", "Quads", "Quads", "Glutes, Hamstrings", "Dumbbell", C),
  ex("Walking Lunge", "Quads", "Quads", "Glutes, Hamstrings", "Dumbbell", C),
  ex("Goblet Squat", "Quads", "Quads", "Glutes, Core", "Dumbbell", C),
  ex("Dumbbell Step-Up", "Quads", "Quads", "Glutes", "Dumbbell", C),
  ex("Leg Extension", "Quads", "Quads", "", "Machine", I),
  // Hamstrings / glutes / calves
  ex("Romanian Deadlift", "Hamstrings/Glutes", "Hamstrings", "Glutes, Lower back", "Barbell", C),
  ex("Dumbbell Romanian Deadlift", "Hamstrings/Glutes", "Hamstrings", "Glutes, Lower back", "Dumbbell", C),
  ex("Sumo Deadlift", "Hamstrings/Glutes", "Glutes", "Quads, Hamstrings, Lower back", "Barbell", C),
  ex("Barbell Hip Thrust", "Hamstrings/Glutes", "Glutes", "Hamstrings", "Barbell", C),
  ex("Good Morning", "Hamstrings/Glutes", "Hamstrings", "Lower back, Glutes", "Barbell", C),
  ex("Lying Leg Curl", "Hamstrings/Glutes", "Hamstrings", "Calves", "Machine", I),
  ex("Seated Leg Curl", "Hamstrings/Glutes", "Hamstrings", "Calves", "Machine", I),
  ex("Cable Pull-Through", "Hamstrings/Glutes", "Glutes", "Hamstrings", "Cable", C),
  ex("Hip Abduction", "Hamstrings/Glutes", "Glutes", "", "Machine", I),
  ex("Kettlebell Swing", "Hamstrings/Glutes", "Glutes", "Hamstrings, Core", "Kettlebell", C),
  ex("Standing Calf Raise", "Hamstrings/Glutes", "Calves", "", "Machine", I),
  ex("Seated Calf Raise", "Hamstrings/Glutes", "Calves", "", "Machine", I),
  // Shoulders
  ex("Overhead Press", "Shoulders", "Front delts", "Triceps, Side delts", "Barbell", C),
  ex("Push Press", "Shoulders", "Front delts", "Triceps, Quads", "Barbell", C),
  ex("Seated Dumbbell Press", "Shoulders", "Front delts", "Triceps, Side delts", "Dumbbell", C),
  ex("Arnold Press", "Shoulders", "Front delts", "Side delts, Triceps", "Dumbbell", C),
  ex("Machine Shoulder Press", "Shoulders", "Front delts", "Triceps, Side delts", "Machine", C),
  ex("Lateral Raise", "Shoulders", "Side delts", "Traps", "Dumbbell", I),
  ex("Cable Lateral Raise", "Shoulders", "Side delts", "Traps", "Cable", I),
  ex("Rear Delt Fly", "Shoulders", "Rear delts", "Upper back", "Dumbbell", I),
  ex("Face Pull", "Shoulders", "Rear delts", "Upper back, Traps", "Cable", I),
  ex("Upright Row", "Shoulders", "Side delts", "Traps, Biceps", "Barbell", C),
  // Arms
  ex("Barbell Curl", "Arms", "Biceps", "Forearms", "Barbell", I),
  ex("EZ-Bar Curl", "Arms", "Biceps", "Forearms", "Barbell", I),
  ex("Dumbbell Curl", "Arms", "Biceps", "Forearms", "Dumbbell", I),
  ex("Hammer Curl", "Arms", "Biceps", "Forearms", "Dumbbell", I),
  ex("Incline Dumbbell Curl", "Arms", "Biceps", "Forearms", "Dumbbell", I),
  ex("Preacher Curl", "Arms", "Biceps", "Forearms", "Barbell", I),
  ex("Cable Curl", "Arms", "Biceps", "Forearms", "Cable", I),
  ex("Triceps Pushdown", "Arms", "Triceps", "", "Cable", I),
  ex("Overhead Triceps Extension", "Arms", "Triceps", "", "Cable", I),
  ex("Skullcrusher", "Arms", "Triceps", "", "Barbell", I),
  ex("Triceps Dip", "Arms", "Triceps", "Chest, Front delts", "Bodyweight", C),
  ex("Wrist Curl", "Arms", "Forearms", "", "Dumbbell", I),
  // Core
  ex("Plank", "Core", "Abs", "Obliques", "Bodyweight", I, "duration"),
  ex("Side Plank", "Core", "Obliques", "Abs", "Bodyweight", I, "duration"),
  ex("Hollow Hold", "Core", "Abs", "Hip flexors", "Bodyweight", I, "duration"),
  ex("Dead Hang", "Core", "Forearms", "Lats", "Bodyweight", I, "duration"),
  ex("Hanging Leg Raise", "Core", "Abs", "Hip flexors", "Bodyweight", I, "bodyweight"),
  ex("Ab Wheel Rollout", "Core", "Abs", "Lats", "Bodyweight", I, "bodyweight"),
  ex("Cable Crunch", "Core", "Abs", "Obliques", "Cable", I),
  ex("Pallof Press", "Core", "Obliques", "Abs", "Cable", I),
  ex("Russian Twist", "Core", "Obliques", "Abs", "Bodyweight", I, "bodyweight"),
];

export const MUSCLE_GROUPS: MuscleGroup[] = [
  "Chest",
  "Back",
  "Quads",
  "Hamstrings/Glutes",
  "Shoulders",
  "Arms",
  "Core",
];

/** Titles other loggers use for the same lift, as token keys */
const ALIASES: Record<string, string> = {
  "Squat (Barbell)": "Barbell Back Squat",
  "Full Squat": "Barbell Back Squat",
  "Deadlift (Barbell)": "Deadlift",
  "Conventional Deadlift": "Deadlift",
  "Romanian Deadlift (Barbell)": "Romanian Deadlift",
  "Bent Over Row (Barbell)": "Barbell Row",
  "Shoulder Press (Dumbbell)": "Seated Dumbbell Press",
  "Overhead Press (Barbell)": "Overhead Press",
  "Standing Military Press (Barbell)": "Overhead Press",
  "Incline Bench Press (Dumbbell)": "Incline Dumbbell Press",
  "Pull Up (Weighted)": "Weighted Pull-Up",
  "Lateral Raise (Dumbbell)": "Lateral Raise",
  "Lat Pulldown (Cable)": "Lat Pulldown",
  "Triceps Pushdown (Cable)": "Triceps Pushdown",
  "Chest Supported Row (Dumbbell)": "Chest-Supported Row",
  "Leg Press (Machine)": "Leg Press",
  "Leg Extension (Machine)": "Leg Extension",
  "Lying Leg Curl (Machine)": "Lying Leg Curl",
  "Seated Leg Curl (Machine)": "Seated Leg Curl",
  "Hip Thrust (Barbell)": "Barbell Hip Thrust",
  "Standing Calf Raise (Machine)": "Standing Calf Raise",
  "Butterfly (Pec Deck)": "Pec Deck",
  "Bicep Curl (Barbell)": "Barbell Curl",
  "Bicep Curl (Dumbbell)": "Dumbbell Curl",
  "Hammer Curl (Dumbbell)": "Hammer Curl",
};

/** Order-insensitive token key: "Bench Press (Barbell)" and "Barbell Bench Press" match. */
function tokenKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

const ALIAS_KEYS = new Map(Object.entries(ALIASES).map(([from, to]) => [tokenKey(from), tokenKey(to)]));

/** Key that links a logged exercise title to a routine or library name. */
export function exerciseKey(name: string): string {
  const key = tokenKey(name) || name.trim().toLowerCase();
  return ALIAS_KEYS.get(key) ?? key;
}

const BY_KEY = new Map(EXERCISES.map((e) => [exerciseKey(e.name), e]));

export function findExercise(name: string): Exercise | null {
  return BY_KEY.get(exerciseKey(name)) ?? null;
}

const LOWER_BODY = /squat|deadlift|lunge|leg |leg$|hip thrust|calf|glute|step-up|good morning|hamstring|quad/i;
const ISOLATION = /curl|extension|raise|fly|flye|pushdown|kickback|shrug|face pull|skullcrusher|pullover|abduction|adduction|crunch/i;
const TIMED = /plank|hold|hang\b|wall sit/i;

/** Library entry, or a best-effort profile inferred from the name of a custom exercise. */
export function exerciseProfile(name: string): Pick<Exercise, "equipment" | "compound" | "tracking"> & {
  lowerBody: boolean;
} {
  const known = findExercise(name);
  if (known) {
    return { ...known, lowerBody: known.group === "Quads" || known.group === "Hamstrings/Glutes" || /deadlift/i.test(name) };
  }
  const equipment: Equipment = /dumbbell|\bdb\b/i.test(name)
    ? "Dumbbell"
    : /kettlebell/i.test(name)
      ? "Kettlebell"
      : /cable/i.test(name)
        ? "Cable"
        : /machine|smith/i.test(name)
          ? "Machine"
          : "Barbell";
  return {
    equipment,
    compound: !ISOLATION.test(name),
    tracking: TIMED.test(name) ? "duration" : "weight",
    lowerBody: LOWER_BODY.test(name),
  };
}

export function searchExercises(query: string, group: MuscleGroup | null): Exercise[] {
  const terms = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  return EXERCISES.filter((e) => {
    if (group && e.group !== group) return false;
    const haystack = `${e.name} ${e.group} ${e.primary} ${e.secondary.join(" ")} ${e.equipment}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

/** Epley estimated one-rep max, rounded like the web app. */
export function estimate1RM(weightKg: number, reps: number): number {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  const raw = reps <= 1 ? weightKg : weightKg * (1 + reps / 30);
  return Math.round(raw * 10) / 10;
}
