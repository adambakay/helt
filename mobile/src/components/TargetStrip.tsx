import { StyleSheet, View } from "react-native";
import { formatDay } from "@/lib/dates";
import { formatKg } from "@/lib/history";
import type { OverloadTarget } from "@/lib/overload";
import { colors, radius } from "@/lib/theme";
import { Button, Tag, Txt } from "./ui";

export function e1rmDeltaText(delta: number | null): string | null {
  if (delta === null) return null;
  return delta === 0 ? "±0" : `${delta > 0 ? "+" : "−"}${formatKg(Math.abs(delta))} kg`;
}

/** The overload recommendation for one lift: what to do next, why, and what it does to e1RM. */
export function TargetStrip({ target, onApply }: { target: OverloadTarget | null; onApply?: () => void }) {
  if (!target) {
    return (
      <View style={styles.strip}>
        <Txt size={12} color={colors.inkMuted} style={{ flex: 1, lineHeight: 17 }}>
          No earlier sets. Log this session to get a target next time.
        </Txt>
      </View>
    );
  }
  const delta = e1rmDeltaText(target.e1rmDelta);
  const loadUp = target.kind === "add_load";
  return (
    <View style={[styles.strip, loadUp && { borderLeftColor: colors.recovery }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.row}>
          <Txt size={11} weight="semibold" color={colors.recoveryText}>
            Next target
          </Txt>
          {loadUp && target.incrementKg && (
            <Tag label={`+${formatKg(target.incrementKg)} kg`} color={colors.recoveryText} soft={colors.recoverySoft} />
          )}
          {target.stalledSessions >= 3 && (
            <Tag label={`Level ${target.stalledSessions} sessions`} color={colors.mustard} soft={colors.mustardSoft} />
          )}
        </View>
        <Txt size={19} weight="semibold">
          {target.headline}
        </Txt>
        <Txt size={12} color={colors.inkSecondary} style={{ lineHeight: 17 }}>
          {target.reason}
        </Txt>
        {target.e1rm !== null && (
          <Txt size={12} color={colors.inkMuted}>
            e1RM {formatKg(target.e1rm)} kg
            {delta && (
              <Txt size={12} weight="medium" color={(target.e1rmDelta ?? 0) > 0 ? colors.recoveryText : colors.inkMuted}>
                {"  "}
                {delta}
              </Txt>
            )}
            {` vs ${formatDay(target.lastDate)}`}
          </Txt>
        )}
      </View>
      {onApply && <Button label="Apply" onPress={onApply} compact accessibilityLabel="Apply target to open sets" />}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.elevated,
    borderRadius: radius.sm,
    borderLeftWidth: 2,
    borderLeftColor: colors.lineStrong,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 10,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 18 },
});
