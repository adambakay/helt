import type { Workout } from "@/types/health";

export type MuscleGroupId =
  | "chest"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "core"
  | "quads"
  | "upper_back"
  | "lats"
  | "lower_back"
  | "glutes"
  | "hamstrings"
  | "calves";

export interface MuscleGroupMeta {
  id: MuscleGroupId;
  label: string;
  view: "front" | "back";
}

export const MUSCLE_GROUPS: MuscleGroupMeta[] = [
  { id: "chest", label: "Chest", view: "front" },
  { id: "shoulders", label: "Shoulders", view: "front" },
  { id: "biceps", label: "Biceps", view: "front" },
  { id: "forearms", label: "Forearms", view: "front" },
  { id: "core", label: "Core", view: "front" },
  { id: "quads", label: "Quads", view: "front" },
  { id: "upper_back", label: "Upper back", view: "back" },
  { id: "lats", label: "Lats", view: "back" },
  { id: "triceps", label: "Triceps", view: "back" },
  { id: "lower_back", label: "Lower back", view: "back" },
  { id: "glutes", label: "Glutes", view: "back" },
  { id: "hamstrings", label: "Hamstrings", view: "back" },
  { id: "calves", label: "Calves", view: "back" },
];

export interface ExerciseMuscleMapping {
  primary: MuscleGroupId[];
  secondary: MuscleGroupId[];
}

export function mapExerciseToMuscles(title: string): ExerciseMuscleMapping {
  const t = title.toLowerCase();

  // Posterior chain & deadlifts
  if (t.includes("deadlift") || t.includes("rdl")) {
    if (t.includes("trap bar") || t.includes("hex")) {
      return { primary: ["quads", "glutes", "hamstrings"], secondary: ["lower_back", "upper_back", "forearms"] };
    }
    return { primary: ["hamstrings", "glutes", "lower_back"], secondary: ["upper_back", "forearms"] };
  }
  if (t.includes("back extension") || t.includes("hyperextension") || t.includes("good morning")) {
    return { primary: ["lower_back", "glutes"], secondary: ["hamstrings"] };
  }

  // Chest & pushing
  if (t.includes("bench") || t.includes("chest press") || t.includes("push up") || t.includes("push-up") || t.includes("fly")) {
    return { primary: ["chest"], secondary: ["shoulders", "triceps"] };
  }
  if (t.includes("dip")) {
    return { primary: ["chest", "triceps"], secondary: ["shoulders"] };
  }
  if (t.includes("overhead press") || t.includes("shoulder press") || t.includes("military press") || t.includes("arnold") || t.includes("lateral raise") || t.includes("front raise")) {
    return { primary: ["shoulders"], secondary: ["triceps", "upper_back"] };
  }

  // Back & pulling
  if (t.includes("chin up") || t.includes("chin-up")) {
    return { primary: ["lats", "biceps"], secondary: ["upper_back", "forearms"] };
  }
  if (t.includes("pull up") || t.includes("pull-up") || t.includes("pulldown") || t.includes("lat pull")) {
    return { primary: ["lats"], secondary: ["upper_back", "biceps", "forearms"] };
  }
  if (t.includes("face pull") || t.includes("rear delt") || t.includes("reverse fly")) {
    return { primary: ["upper_back", "shoulders"], secondary: ["biceps"] };
  }
  if (t.includes("row") || t.includes("shrug")) {
    return { primary: ["upper_back", "lats"], secondary: ["biceps", "forearms", "lower_back"] };
  }

  // Arms & grip
  if (t.includes("dead hang") || t.includes("farmers") || t.includes("farmer's") || t.includes("wrist")) {
    return { primary: ["forearms"], secondary: ["upper_back", "core"] };
  }
  if (t.includes("reverse curl")) {
    return { primary: ["forearms", "biceps"], secondary: [] };
  }
  if (t.includes("curl")) {
    return { primary: ["biceps"], secondary: ["forearms"] };
  }
  if (t.includes("skullcrusher") || t.includes("tricep") || t.includes("pushdown") || t.includes("overhead extension")) {
    return { primary: ["triceps"], secondary: [] };
  }

  // Legs
  if (t.includes("squat") || t.includes("leg press") || t.includes("hack squat")) {
    return { primary: ["quads", "glutes"], secondary: ["hamstrings", "core"] };
  }
  if (t.includes("lunge") || t.includes("split squat") || t.includes("step up") || t.includes("step-up")) {
    return { primary: ["quads", "glutes"], secondary: ["hamstrings", "calves"] };
  }
  if (t.includes("leg extension")) {
    return { primary: ["quads"], secondary: [] };
  }
  if (t.includes("leg curl") || t.includes("hamstring")) {
    return { primary: ["hamstrings"], secondary: ["calves"] };
  }
  if (t.includes("hip thrust") || t.includes("glute")) {
    return { primary: ["glutes"], secondary: ["hamstrings"] };
  }
  if (t.includes("calf")) {
    return { primary: ["calves"], secondary: [] };
  }

  // Core
  if (t.includes("plank") || t.includes("crunch") || t.includes("ab ") || t.includes("abs") || t.includes("leg raise") || t.includes("pallof") || t.includes("woodchop")) {
    return { primary: ["core"], secondary: [] };
  }

  return { primary: [], secondary: [] };
}

export interface MuscleLoadEntry {
  id: MuscleGroupId;
  label: string;
  sets: number;
}

export function computeMuscleLoadFromWorkouts(
  workouts: Workout[],
): { map: Record<MuscleGroupId, number>; ranked: MuscleLoadEntry[] } {
  const counts: Record<MuscleGroupId, number> = {
    chest: 0,
    shoulders: 0,
    biceps: 0,
    triceps: 0,
    forearms: 0,
    core: 0,
    quads: 0,
    upper_back: 0,
    lats: 0,
    lower_back: 0,
    glutes: 0,
    hamstrings: 0,
    calves: 0,
  };

  for (const w of workouts) {
    for (const ex of w.exercises) {
      const working = ex.sets.filter((s) => s.type !== "warmup");
      const setCount = working.length > 0 ? working.length : ex.sets.length;
      if (setCount === 0) continue;

      const mapping = mapExerciseToMuscles(ex.title);
      for (const m of mapping.primary) {
        counts[m] += setCount;
      }
      for (const m of mapping.secondary) {
        counts[m] += setCount * 0.5;
      }
    }
  }

  for (const key of Object.keys(counts) as MuscleGroupId[]) {
    counts[key] = Math.round(counts[key] * 10) / 10;
  }

  const ranked = MUSCLE_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    sets: counts[g.id],
  }))
    .filter((e) => e.sets > 0)
    .sort((a, b) => b.sets - a.sets);

  return { map: counts, ranked };
}
