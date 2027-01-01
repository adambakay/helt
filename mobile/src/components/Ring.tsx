import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { colors } from "@/lib/theme";
import { Txt } from "./ui";

/** Single-track score ring. `target` marks a range (0-1) on the same track. */
export function Ring({
  label,
  value,
  unit,
  fraction,
  color,
  target,
  size = 96,
}: {
  label: string;
  value: string;
  unit?: string;
  fraction: number;
  color: string;
  target?: { from: number; to: number } | null;
  size?: number;
}) {
  const box = 128;
  const r = 54;
  const circumference = 2 * Math.PI * r;
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const filled = clamp(fraction);
  const arc = { cx: box / 2, cy: box / 2, r, fill: "none", strokeWidth: 10 } as const;
  const from = target ? clamp(target.from) : 0;
  const to = target ? clamp(target.to) : 0;
  return (
    <View
      style={{ alignItems: "center", gap: 8, flex: 1 }}
      accessible
      accessibilityLabel={`${label} ${value}${unit ?? ""}`}
    >
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${box} ${box}`}
          style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}
        >
          <Circle {...arc} stroke={colors.elevated} />
          {to > from && (
            <Circle
              {...arc}
              stroke={color}
              strokeOpacity={0.34}
              strokeDasharray={`${(to - from) * circumference} ${circumference}`}
              strokeDashoffset={-from * circumference}
            />
          )}
          {filled > 0 && (
            <Circle
              {...arc}
              stroke={color}
              strokeLinecap="round"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={circumference * (1 - filled)}
            />
          )}
        </Svg>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <Txt size={23} weight="semibold" maxFontSizeMultiplier={1.15}>
            {value}
          </Txt>
          {unit && (
            <Txt size={12} color={colors.inkMuted} maxFontSizeMultiplier={1.15}>
              {unit}
            </Txt>
          )}
        </View>
      </View>
      <Txt size={13} weight="medium" color={colors.inkSecondary}>
        {label}
      </Txt>
    </View>
  );
}
