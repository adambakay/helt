import type { HrZones, WorkoutCategory } from "./types";

/**
 * Mirrors ACTIVITY_CATALOG, HR_ZONES and computeSingleWorkoutStrain in the web app, so the
 * strain shown live is the strain Helt shows after the save. `server-contract.test.ts` checks
 * this file against the web source.
 */
export type ActivityGroup =
  | "Cardio"
  | "Strength"
  | "Thermal & Recovery"
  | "Mobility & Mind"
  | "Lifestyle";

export interface Activity {
  id: string;
  label: string;
  group: ActivityGroup;
  category: WorkoutCategory;
  /** Multiplier on heart-rate load; 0 means the session never adds strain */
  strainMultiplier: number;
  isRecoveryModality: boolean;
}

const recovery = (id: string, label: string, group: ActivityGroup): Activity => ({
  id,
  label,
  group,
  category: "recovery",
  strainMultiplier: 0,
  isRecoveryModality: true,
});

const active = (
  id: string,
  label: string,
  group: ActivityGroup,
  category: WorkoutCategory,
  strainMultiplier = 1,
): Activity => ({ id, label, group, category, strainMultiplier, isRecoveryModality: false });

export const ACTIVITY_CATALOG: Activity[] = [
  recovery("sauna", "Sauna", "Thermal & Recovery"),
  recovery("infrared_sauna", "Infrared Sauna", "Thermal & Recovery"),
  recovery("steam_room", "Steam Room", "Thermal & Recovery"),
  recovery("cold_plunge", "Cold Plunge / Ice Bath", "Thermal & Recovery"),
  recovery("contrast_therapy", "Contrast Therapy", "Thermal & Recovery"),
  recovery("hot_tub", "Hot Tub / Hydrotherapy", "Thermal & Recovery"),
  recovery("stretching", "Stretching", "Mobility & Mind"),
  recovery("mobility", "Mobility & Rehab", "Mobility & Mind"),
  recovery("foam_rolling", "Foam Rolling", "Mobility & Mind"),
  recovery("restorative_yoga", "Restorative Yoga", "Mobility & Mind"),
  recovery("breathwork", "Breathwork", "Mobility & Mind"),
  recovery("meditation", "Meditation / NSDR", "Mobility & Mind"),
  recovery("massage", "Massage / Compression", "Mobility & Mind"),
  recovery("nap", "Nap", "Mobility & Mind"),
  active("running", "Outdoor Run", "Cardio", "cardio"),
  active("treadmill", "Treadmill Run", "Cardio", "cardio"),
  active("swimming", "Swimming", "Cardio", "cardio"),
  active("cycling", "Cycling", "Cardio", "cardio"),
  active("rowing", "Rowing", "Cardio", "cardio"),
  active("hiit", "HIIT / Intervals", "Cardio", "cardio"),
  active("hiking", "Hiking / Rucking", "Cardio", "cardio", 0.9),
  active("elliptical", "Elliptical / SkiErg", "Cardio", "cardio"),
  active("court_sport", "Tennis / Padel / Basketball", "Cardio", "cardio"),
  active("weightlifting", "Strength Training", "Strength", "strength"),
  active("kettlebell", "Kettlebell / Functional", "Strength", "strength"),
  active("climbing", "Climbing / Bouldering", "Strength", "strength", 0.9),
  active("pilates", "Pilates / Core", "Strength", "strength", 0.65),
  active("walking", "Casual Walk", "Lifestyle", "other", 0.25),
  active("golf", "Golf", "Lifestyle", "other", 0.3),
  active("commute", "Commute / Errands", "Lifestyle", "other", 0.25),
];

const BY_ID = new Map(ACTIVITY_CATALOG.map((a) => [a.id, a]));

export function getActivity(id: string): Activity {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown activity: ${id}`);
  return found;
}

/** A startable entry on the Live tab. Several entries may share one catalog id. */
export interface LiveOption {
  key: string;
  title: string;
  activityType: string;
  /** Outdoor activities that can record distance from GPS */
  gps: boolean;
}

const option = (activityType: string, title: string, gps = false, key = activityType): LiveOption => ({
  key,
  title,
  activityType,
  gps,
});

export const CARDIO_OPTIONS: LiveOption[] = [
  option("running", "Outdoor Run", true),
  option("cycling", "Cycling", true),
  option("walking", "Walk", true),
  option("hiit", "HIIT"),
  option("rowing", "Rowing"),
  // The catalog files stair machines under "hiit" and has no id of their own for them
  option("hiit", "Stair Climber", false, "stair_climber"),
  option("swimming", "Swimming"),
  option("treadmill", "Treadmill"),
  option("hiking", "Hike", true),
  option("elliptical", "Elliptical"),
  option("court_sport", "Court Sport"),
];

export const RECOVERY_OPTIONS: LiveOption[] = [
  option("sauna", "Sauna"),
  option("cold_plunge", "Cold Plunge"),
  option("contrast_therapy", "Contrast Therapy"),
  option("stretching", "Stretching"),
  option("mobility", "Mobility"),
  option("breathwork", "Breathwork"),
  option("meditation", "Meditation"),
  option("massage", "Massage"),
  option("infrared_sauna", "Infrared Sauna"),
  option("steam_room", "Steam Room"),
  option("hot_tub", "Hot Tub"),
  option("foam_rolling", "Foam Rolling"),
  option("restorative_yoga", "Restorative Yoga"),
  option("nap", "Nap"),
];

export type ZoneKey = keyof HrZones;

export const HR_ZONES: { key: ZoneKey; label: string; name: string; range: string; color: string }[] = [
  { key: "z1", label: "Z1", name: "Easy", range: "<136", color: "#5fa8ff" },
  { key: "z2", label: "Z2", name: "Aerobic", range: "136–154", color: "#3dd6c8" },
  { key: "z3", label: "Z3", name: "Tempo", range: "155–169", color: "#8fcf5f" },
  { key: "z4", label: "Z4", name: "Threshold", range: "170–183", color: "#f2a93b" },
  { key: "z5", label: "Z5", name: "Max", range: "184+", color: "#ef5b67" },
];

export function classifyHrZone(bpm: number): ZoneKey {
  if (bpm >= 184) return "z5";
  if (bpm >= 170) return "z4";
  if (bpm >= 155) return "z3";
  if (bpm >= 136) return "z2";
  return "z1";
}

export function zoneColor(bpm: number): string {
  const key = classifyHrZone(bpm);
  return HR_ZONES.find((z) => z.key === key)!.color;
}

/** Edwards TRIMP: minutes in each zone weighted 1 to 5. */
export function edwardsTrimp(zones: HrZones): number {
  return zones.z1 + zones.z2 * 2 + zones.z3 * 3 + zones.z4 * 4 + zones.z5 * 5;
}

export interface StrainInput {
  activityType: string;
  durationMin: number;
  /** Zone minutes, or null when the session has no usable heart rate */
  zones: HrZones | null;
  /** Logged non-warm-up sets */
  workingSets?: number;
}

/** 0-21 strain of one session. Recovery modalities always return 0. */
export function computeStrain({ activityType, durationMin, zones, workingSets = 0 }: StrainInput): number {
  const { strainMultiplier, category } = getActivity(activityType);
  if (strainMultiplier <= 0) return 0;
  const trimp = zones
    ? edwardsTrimp(zones) * strainMultiplier
    : Math.max(0, durationMin) * (category === "cardio" ? 1.8 : 1.1) * strainMultiplier;
  const load = trimp + workingSets * 1.4;
  if (load <= 0) return 0;
  const strain = 21 * (1 - Math.exp(-load / 160));
  return Math.round(Math.max(0.1, Math.min(21, strain)) * 10) / 10;
}
