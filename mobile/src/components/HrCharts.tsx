import { useState } from "react";
import { View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { classifyHrZone, HR_ZONES } from "@/lib/catalog";
import { formatClock } from "@/lib/dates";
import { colors } from "@/lib/theme";
import type { HrPoint, HrZones } from "@/lib/types";
import { Txt } from "./ui";

/** Current zone plus time spent in each. */
export function ZoneBars({ zones, bpm }: { zones: HrZones; bpm: number | null }) {
  const current = bpm === null ? null : classifyHrZone(bpm);
  const total = HR_ZONES.reduce((n, z) => n + zones[z.key], 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {HR_ZONES.map((z) => (
          <View
            key={z.key}
            style={{ flex: 1, height: 10, borderRadius: 3, backgroundColor: z.color, opacity: current === z.key ? 1 : 0.22 }}
          />
        ))}
      </View>
      <View style={{ gap: 8 }}>
        {HR_ZONES.map((z) => {
          const active = current === z.key;
          const share = total > 0 ? zones[z.key] / total : 0;
          return (
            <View
              key={z.key}
              accessible
              accessibilityLabel={`${z.name}, ${formatClock(zones[z.key] * 60)}${active ? ", current zone" : ""}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Txt size={12} weight="semibold" color={z.color} style={{ width: 22 }}>
                {z.label}
              </Txt>
              <Txt size={12} color={active ? colors.ink : colors.inkMuted} style={{ width: 118 }} numberOfLines={1}>
                {z.name} {z.range}
              </Txt>
              <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.elevated }}>
                <View style={{ width: `${share * 100}%`, height: 4, borderRadius: 2, backgroundColor: z.color }} />
              </View>
              <Txt
                size={12}
                weight={active ? "semibold" : "regular"}
                color={active ? colors.ink : colors.inkSecondary}
                style={{ minWidth: 42, textAlign: "right" }}
              >
                {formatClock(zones[z.key] * 60)}
              </Txt>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const MAX_POINTS = 160;
/** Points further apart than this were not recorded continuously */
const GAP_MIN = 0.5;

/** Heart rate over the session. Gaps in the recording stay gaps in the line. */
export function HrCurve({ points, color, height = 120 }: { points: HrPoint[]; color: string; height?: number }) {
  const [width, setWidth] = useState(0);
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const shown = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const bpms = shown.map((p) => p.bpm);
  const lo = Math.floor((Math.min(...bpms) - 5) / 10) * 10;
  const hi = Math.ceil((Math.max(...bpms) + 5) / 10) * 10;
  const start = shown[0]?.min ?? 0;
  const span = Math.max(0.1, (shown[shown.length - 1]?.min ?? 0) - start);
  const plot = Math.max(0, width - 30);
  const x = (min: number) => ((min - start) / span) * plot;
  const y = (bpm: number) => 6 + (1 - (bpm - lo) / (hi - lo)) * (height - 12);
  const gap = Math.max(GAP_MIN, (step * 5 * 2.5) / 60);
  const d = shown
    .map((p, i) => `${i === 0 || p.min - shown[i - 1].min > gap ? "M" : "L"}${x(p.min).toFixed(1)} ${y(p.bpm).toFixed(1)}`)
    .join("");
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {shown.length < 2 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Txt size={13} color={colors.inkMuted}>
            The curve appears after a few seconds of heart rate
          </Txt>
        </View>
      ) : (
        width > 0 && (
          <>
            <Svg
              width={width}
              height={height}
              accessibilityLabel={`Heart rate from ${Math.min(...bpms)} to ${Math.max(...bpms)} bpm`}
            >
              {[lo, hi].map((v) => (
                <Line key={v} x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke={colors.line} strokeWidth={1} />
              ))}
              <Path d={d} stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            </Svg>
            {[lo, hi].map((v) => (
              <Txt
                key={v}
                size={11}
                color={colors.inkMuted}
                maxFontSizeMultiplier={1}
                style={{ position: "absolute", right: 0, top: y(v) - 7 }}
              >
                {v}
              </Txt>
            ))}
          </>
        )
      )}
    </View>
  );
}
