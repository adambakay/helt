"use client";

import Body, { type ExtendedBodyPart, type Slug } from "react-muscle-highlighter";
import type { MuscleGroupId, MuscleLoadEntry } from "@/lib/muscle-map";

const MUSCLE_TO_SLUGS: Record<MuscleGroupId, Slug[]> = {
  chest: ["chest"],
  shoulders: ["deltoids"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearm"],
  core: ["abs", "obliques"],
  quads: ["quadriceps", "adductors"],
  upper_back: ["trapezius", "upper-back"],
  lats: ["upper-back"],
  lower_back: ["lower-back"],
  glutes: ["gluteal"],
  hamstrings: ["hamstring"],
  calves: ["calves", "tibialis"],
};

// The library paints any part it gets no data for in its own hard-coded grey and ignores
// `defaultFill`, so untrained parts are passed explicitly with the theme's base colour.
const ALL_SLUGS: Slug[] = [
  "abs", "adductors", "ankles", "biceps", "calves", "chest", "deltoids", "feet", "forearm",
  "gluteal", "hamstring", "hands", "head", "knees", "lower-back", "neck", "obliques",
  "quadriceps", "tibialis", "trapezius", "triceps", "upper-back",
];

// Warm intensity gradient (Low -> Moderate -> High)
const INTENSITY_COLORS = ["var(--muscle-low)", "var(--muscle-mid)", "var(--muscle-high)"] as const;

function intensityLevel(sets: number, maxSets: number): number {
  if (sets <= 0 || maxSets <= 0) return 0;
  const ratio = sets / maxSets;
  if (ratio >= 0.68) return 3;
  if (ratio >= 0.34) return 2;
  return 1;
}

function barColor(sets: number, maxSets: number): string {
  const lvl = intensityLevel(sets, maxSets);
  if (lvl === 3) return INTENSITY_COLORS[2];
  if (lvl === 2) return INTENSITY_COLORS[1];
  if (lvl === 1) return INTENSITY_COLORS[0];
  return "var(--chart-band)";
}

export function MuscleMap({
  map,
  ranked,
  compact = false,
  unitLabel = "sets",
}: {
  map: Record<MuscleGroupId, number>;
  ranked: MuscleLoadEntry[];
  compact?: boolean;
  unitLabel?: string;
}) {
  const maxSets = Math.max(1, ...Object.values(map));

  // Merge MuscleGroupIds that share a slug (e.g. upper_back + lats -> upper-back)
  const slugSets = new Map<Slug, number>();
  for (const [groupId, sets] of Object.entries(map) as [MuscleGroupId, number][]) {
    if (sets <= 0) continue;
    for (const slug of MUSCLE_TO_SLUGS[groupId]) {
      slugSets.set(slug, Math.max(slugSets.get(slug) ?? 0, sets));
    }
  }

  const bodyData: ExtendedBodyPart[] = ALL_SLUGS.map((slug) => {
    const sets = slugSets.get(slug);
    return sets
      ? { slug, intensity: intensityLevel(sets, maxSets) }
      : { slug, styles: { fill: "var(--muscle-base)" } };
  });

  const scale = compact ? 0.82 : 1.05;

  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-center">
      {/* Front & Back Anatomical Human Models */}
      <div className="flex w-full shrink-0 items-center justify-center gap-3 sm:gap-6 md:w-auto">
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 md:flex-none [&_path]:!cursor-default [&_svg]:h-auto [&_svg]:max-w-full">
          <Body
            data={bodyData}
            side="front"
            gender="male"
            scale={scale}
            colors={INTENSITY_COLORS}
            defaultFill="var(--muscle-base)"
            defaultStroke="var(--muscle-stroke)"
            defaultStrokeWidth={0.8}
            border="var(--muscle-outline)"
            hiddenParts={["hair"]}
          />
          <span className="text-[11px] text-[var(--ink-muted)]">
            Front
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 md:flex-none [&_path]:!cursor-default [&_svg]:h-auto [&_svg]:max-w-full">
          <Body
            data={bodyData}
            side="back"
            gender="male"
            scale={scale}
            colors={INTENSITY_COLORS}
            defaultFill="var(--muscle-base)"
            defaultStroke="var(--muscle-stroke)"
            defaultStrokeWidth={0.8}
            border="var(--muscle-outline)"
            hiddenParts={["hair"]}
          />
          <span className="text-[11px] text-[var(--ink-muted)]">
            Back
          </span>
        </div>
      </div>

      {/* Ranked Muscle Group Bars */}
      <div className="min-w-0 flex-1 space-y-3">
        {ranked.slice(0, compact ? 6 : 8).map((item) => {
          const pct = Math.max(8, Math.round((item.sets / maxSets) * 100));
          return (
            <div key={item.id} className="flex items-center gap-3 text-[12px] tabular-nums">
              <span className="w-24 shrink-0 truncate text-[var(--ink-secondary)]">
                {item.label}
              </span>
              <div className="meter min-w-0 flex-1">
                <div
                  style={{
                    width: `${pct}%`,
                    backgroundColor: barColor(item.sets, maxSets),
                  }}
                />
              </div>
              <span className="w-16 shrink-0 text-right font-medium text-[var(--ink-primary)]">
                {item.sets} {unitLabel}
              </span>
            </div>
          );
        })}
        {ranked.length === 0 && (
          <div className="text-[12px] text-[var(--ink-muted)]">
            No strength sets logged in this window.
          </div>
        )}
      </div>
    </div>
  );
}
