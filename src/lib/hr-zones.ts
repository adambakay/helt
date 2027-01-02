import type { HrZonesMinutes } from "@/types/health";

export interface HrZoneDefinition {
  key: keyof HrZonesMinutes;
  label: string;
  minBpm: number | null;
  maxBpm: number | null;
  rangeLabel: string;
  color: string;
}

/**
 * Custom aerobic-calibrated 5-zone model (Z2 centered around ~150 bpm):
 * - Z1 (Recovery):  < 136 bpm
 * - Z2 (Aerobic):   136 – 154 bpm
 * - Z3 (Tempo):     155 – 169 bpm
 * - Z4 (Threshold): 170 – 183 bpm
 * - Z5 (VO2 max):   184+ bpm
 */
export const HR_ZONES: HrZoneDefinition[] = [
  { key: "z1", label: "Zone 1", minBpm: null, maxBpm: 135, rangeLabel: "<136 bpm", color: "var(--zone-1)" },
  { key: "z2", label: "Zone 2", minBpm: 136, maxBpm: 154, rangeLabel: "136–154 bpm", color: "var(--zone-2)" },
  { key: "z3", label: "Zone 3", minBpm: 155, maxBpm: 169, rangeLabel: "155–169 bpm", color: "var(--zone-3)" },
  { key: "z4", label: "Zone 4", minBpm: 170, maxBpm: 183, rangeLabel: "170–183 bpm", color: "var(--zone-4)" },
  { key: "z5", label: "Zone 5", minBpm: 184, maxBpm: null, rangeLabel: "184+ bpm", color: "var(--zone-5)" },
];

export function classifyHrZone(bpm: number): keyof HrZonesMinutes {
  if (bpm >= 184) return "z5";
  if (bpm >= 170) return "z4";
  if (bpm >= 155) return "z3";
  if (bpm >= 136) return "z2";
  return "z1";
}

export function hrZoneColor(bpm: number): string {
  const key = classifyHrZone(bpm);
  return HR_ZONES.find((z) => z.key === key)?.color ?? "var(--zone-1)";
}

export function computeZonesFromHrSeries(
  hrSeries: Array<{ min: number; bpm: number }>,
  durationMin: number,
): HrZonesMinutes {
  const buckets = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
  if (hrSeries.length === 0) return buckets;
  const perPt = durationMin / hrSeries.length;
  for (const pt of hrSeries) {
    buckets[classifyHrZone(pt.bpm)] += perPt;
  }
  return {
    z1: Math.round(buckets.z1),
    z2: Math.round(buckets.z2),
    z3: Math.round(buckets.z3),
    z4: Math.round(buckets.z4),
    z5: Math.round(buckets.z5),
  };
}
