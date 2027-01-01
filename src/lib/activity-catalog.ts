import type { Workout } from "@/types/health";

export type ActivityClass =
  | "cardio"
  | "strength"
  | "thermal_recovery"
  | "restorative"
  | "lifestyle";

export interface ActivityDefinition {
  id: string;
  label: string;
  group: "Cardio" | "Strength" | "Thermal & Recovery" | "Mobility & Mind" | "Lifestyle";
  category: Workout["category"];
  physiologicalClass: ActivityClass;
  /** Multiplier applied to HR-zone TRIMP (0 = does not inflate daily strain) */
  strainMultiplier: number;
  /** Whether this session counts toward 7d:28d EWMA ACWR training load */
  countsTowardAcwr: boolean;
  /** Whether HR zones count toward Seiler 80/20 cardio intensity balance */
  countsTowardCardioZones: boolean;
  /** Whether this session counts as a recovery modality in N-of-1 ML recovery drivers */
  isRecoveryModality: boolean;
  /** Lowercase title keywords for automatic matching on synced workouts */
  keywords: string[];
}

export const ACTIVITY_CATALOG: ActivityDefinition[] = [
  // ── Thermal & Recovery (0× strain, excluded from ACWR/80-20, tracked as recovery habit) ──
  {
    id: "sauna",
    label: "Sauna",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["sauna", "finnish sauna"],
  },
  {
    id: "infrared_sauna",
    label: "Infrared Sauna",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["infrared sauna", "ir sauna"],
  },
  {
    id: "steam_room",
    label: "Steam Room",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["steam room", "steam bath"],
  },
  {
    id: "cold_plunge",
    label: "Cold Plunge / Ice Bath",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["cold plunge", "ice bath", "cold exposure", "cold shower", "cryotherapy"],
  },
  {
    id: "contrast_therapy",
    label: "Contrast Therapy",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["contrast therapy", "hot cold"],
  },
  {
    id: "hot_tub",
    label: "Hot Tub / Hydrotherapy",
    group: "Thermal & Recovery",
    category: "recovery",
    physiologicalClass: "thermal_recovery",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["hot tub", "jacuzzi", "hydrotherapy", "epsom"],
  },

  // ── Mobility & Mind (0× strain, excluded from ACWR/80-20, tracked as recovery habit) ──
  {
    id: "stretching",
    label: "Stretching",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["stretch", "stretching", "cooldown", "cool down"],
  },
  {
    id: "mobility",
    label: "Mobility & Rehab",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["mobility", "rehab", "physical therapy", "physio"],
  },
  {
    id: "foam_rolling",
    label: "Foam Rolling",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["foam roll", "myofascial", "lacrosse ball"],
  },
  {
    id: "restorative_yoga",
    label: "Restorative Yoga",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["restorative yoga", "yin yoga", "yoga"],
  },
  {
    id: "breathwork",
    label: "Breathwork",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["breathwork", "breathing", "wim hof", "box breathing"],
  },
  {
    id: "meditation",
    label: "Meditation / NSDR",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["meditation", "mindfulness", "nsdr", "yoga nidra"],
  },
  {
    id: "massage",
    label: "Massage / Compression",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["massage", "percussion", "normatec", "compression boots"],
  },
  {
    id: "nap",
    label: "Nap",
    group: "Mobility & Mind",
    category: "recovery",
    physiologicalClass: "restorative",
    strainMultiplier: 0,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: true,
    keywords: ["nap"],
  },

  // ── Cardio (1.0× TRIMP, counts toward ACWR & Seiler 80/20) ──
  {
    id: "running",
    label: "Outdoor Run",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["outdoor run", "run", "running", "jog"],
  },
  {
    id: "treadmill",
    label: "Treadmill Run",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["treadmill", "indoor run"],
  },
  {
    id: "swimming",
    label: "Swimming",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["swim", "swimming", "pool"],
  },
  {
    id: "cycling",
    label: "Cycling",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["cycling", "bike", "spin", "peloton", "biking"],
  },
  {
    id: "rowing",
    label: "Rowing",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["rowing", "erg", "concept2"],
  },
  {
    id: "hiit",
    label: "HIIT / Intervals",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["hiit", "interval", "metcon", "sprint", "stairmaster"],
  },
  {
    id: "hiking",
    label: "Hiking / Rucking",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 0.9,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["hike", "hiking", "ruck", "trail"],
  },
  {
    id: "elliptical",
    label: "Elliptical / SkiErg",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["elliptical", "skierg", "cross trainer"],
  },
  {
    id: "court_sport",
    label: "Tennis / Padel / Basketball",
    group: "Cardio",
    category: "cardio",
    physiologicalClass: "cardio",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: true,
    isRecoveryModality: false,
    keywords: ["tennis", "padel", "pickleball", "basketball", "soccer", "football", "squash"],
  },

  // ── Strength (1.0× INOL + light HR, counts toward ACWR) ──
  {
    id: "weightlifting",
    label: "Strength Training",
    group: "Strength",
    category: "strength",
    physiologicalClass: "strength",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["strength", "weight", "lifting", "hypertrophy", "upper", "lower", "push", "pull", "legs", "full body"],
  },
  {
    id: "kettlebell",
    label: "Kettlebell / Functional",
    group: "Strength",
    category: "strength",
    physiologicalClass: "strength",
    strainMultiplier: 1,
    countsTowardAcwr: true,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["kettlebell", "functional", "crossfit", "calisthenics"],
  },
  {
    id: "climbing",
    label: "Climbing / Bouldering",
    group: "Strength",
    category: "strength",
    physiologicalClass: "strength",
    strainMultiplier: 0.9,
    countsTowardAcwr: true,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["climb", "boulder"],
  },
  {
    id: "pilates",
    label: "Pilates / Core",
    group: "Strength",
    category: "strength",
    physiologicalClass: "strength",
    strainMultiplier: 0.65,
    countsTowardAcwr: true,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["pilates", "core", "abs"],
  },

  // ── Lifestyle (0.25× strain, excluded from ACWR & 80/20) ──
  {
    id: "walking",
    label: "Casual Walk",
    group: "Lifestyle",
    category: "other",
    physiologicalClass: "lifestyle",
    strainMultiplier: 0.25,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["walk", "walking", "stroll", "dog walk"],
  },
  {
    id: "golf",
    label: "Golf",
    group: "Lifestyle",
    category: "other",
    physiologicalClass: "lifestyle",
    strainMultiplier: 0.3,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["golf"],
  },
  {
    id: "commute",
    label: "Commute / Errands",
    group: "Lifestyle",
    category: "other",
    physiologicalClass: "lifestyle",
    strainMultiplier: 0.25,
    countsTowardAcwr: false,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: ["commute", "gardening", "yard work", "housework"],
  },
];

const BY_ID = new Map(ACTIVITY_CATALOG.map((a) => [a.id, a]));

export const ACTIVITY_GROUPS: ActivityDefinition["group"][] = [
  "Thermal & Recovery",
  "Mobility & Mind",
  "Cardio",
  "Strength",
  "Lifestyle",
];

/**
 * Find an activity definition by exact ID or fuzzy label/keyword match.
 */
export function findActivityDefinition(input: string): ActivityDefinition | null {
  const norm = input.trim().toLowerCase();
  if (!norm) return null;
  const direct = BY_ID.get(norm.replace(/[\s-]+/g, "_"));
  if (direct) return direct;
  const byLabel = ACTIVITY_CATALOG.find((a) => a.label.toLowerCase() === norm);
  if (byLabel) return byLabel;
  // Prefer longer keyword matches first so "infrared sauna" beats "sauna"
  let best: ActivityDefinition | null = null;
  let bestLen = 0;
  for (const def of ACTIVITY_CATALOG) {
    for (const kw of def.keywords) {
      if (norm.includes(kw) && kw.length > bestLen) {
        best = def;
        bestLen = kw.length;
      }
    }
  }
  return best;
}

const DEFAULT_PROFILES: Record<Workout["category"], ActivityDefinition> = {
  cardio: ACTIVITY_CATALOG.find((a) => a.id === "running")!,
  strength: ACTIVITY_CATALOG.find((a) => a.id === "weightlifting")!,
  recovery: ACTIVITY_CATALOG.find((a) => a.id === "stretching")!,
  other: {
    id: "other",
    label: "Other Activity",
    group: "Lifestyle",
    category: "other",
    physiologicalClass: "lifestyle",
    strainMultiplier: 0.75,
    countsTowardAcwr: true,
    countsTowardCardioZones: false,
    isRecoveryModality: false,
    keywords: [],
  },
};

/**
 * Resolve the physiological rules for any Workout record.
 * Priority: explicit `activityType` -> title keyword match -> category default.
 */
export function resolveActivityProfile(
  workout: Pick<Workout, "activityType" | "title" | "category">,
): ActivityDefinition {
  if (workout.activityType) {
    const exact = BY_ID.get(workout.activityType);
    if (exact) return exact;
  }
  const byTitle = findActivityDefinition(workout.title);
  if (byTitle) return byTitle;
  return DEFAULT_PROFILES[workout.category] ?? DEFAULT_PROFILES.other;
}
