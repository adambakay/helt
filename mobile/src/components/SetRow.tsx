import { Check, Trash2 } from "lucide-react-native";
import { memo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { formatKg, formatSet } from "@/lib/history";
import { colors, fonts, radius } from "@/lib/theme";
import type { SetType } from "@/lib/types";
import { applyTarget, type DraftSet, removeSet, type SetRowModel, setSetField, setSetType, toggleSet } from "@/state/workout";
import { Chip, IconButton, Txt } from "./ui";

export const SET_TYPES: { value: SetType; short: string; label: string; color: string }[] = [
  { value: "normal", short: "", label: "Normal", color: colors.ink },
  { value: "warmup", short: "W", label: "Warm-up", color: colors.mustard },
  { value: "dropset", short: "D", label: "Drop", color: colors.strain },
  { value: "failure", short: "F", label: "Failure", color: colors.danger },
];

/** What the row says about a checked set. Plain numbers, one highlight at most. */
function verdict(row: SetRowModel, complete: boolean): { text: string; color: string } | null {
  const r = row.result;
  if (!r) return null;
  const e1rm = r.e1rm ? `e1RM ${formatKg(r.e1rm)}` : null;
  if (r.outcome === "pr") {
    return { text: `${complete ? "PR" : "Recent best"} · ${e1rm}`, color: colors.mustard };
  }
  if (r.outcome === "target") return { text: e1rm ? `Target hit · ${formatKg(r.e1rm!)}` : "Target hit", color: colors.recoveryText };
  if (r.outcome === "beats_last") return { text: `Beats last · ${formatKg(r.e1rm!)}`, color: colors.recoveryText };
  return e1rm ? { text: e1rm, color: colors.inkMuted } : null;
}

function SetRowImpl({
  exerciseId,
  set,
  number,
  row,
  timed,
  historyComplete,
}: {
  exerciseId: string;
  set: DraftSet;
  /** Position among working sets, 1-based */
  number: number;
  row: SetRowModel;
  timed: boolean;
  historyComplete: boolean;
}) {
  const [open, setOpen] = useState(false);
  const type = SET_TYPES.find((t) => t.value === set.type)!;
  const name = set.type === "normal" ? `Set ${number}` : `${type.label} set`;
  const result = verdict(row, historyComplete);
  const amountLabel = timed ? "seconds" : "reps";

  const input = (field: "weight" | "amount", ghost: string) => (
    <TextInput
      value={set[field]}
      onChangeText={(v) => setSetField(exerciseId, set.id, field, v)}
      placeholder={ghost || (field === "weight" ? "BW" : "0")}
      placeholderTextColor={ghost ? "rgba(67,199,149,0.72)" : colors.inkMuted}
      inputMode={field === "weight" ? "decimal" : "numeric"}
      editable={!set.done}
      selectTextOnFocus
      maxFontSizeMultiplier={1.2}
      accessibilityLabel={`${name} ${field === "weight" ? "weight in kilograms" : amountLabel}${ghost ? `, suggested ${ghost}` : ""}`}
      style={[styles.input, set.done && styles.inputDone]}
    />
  );

  return (
    <View>
      <Animated.View style={[styles.row, set.done && { backgroundColor: colors.recoverySoft }]}>
        <Pressable
          onPress={() => setOpen(!open)}
          accessibilityRole="button"
          accessibilityLabel={`${name}. Change set type`}
          accessibilityState={{ expanded: open }}
          style={styles.type}
        >
          <Txt size={14} weight="semibold" color={type.color} maxFontSizeMultiplier={1.2}>
            {type.short || number}
          </Txt>
        </Pressable>

        <Pressable
          onPress={() => applyTarget(exerciseId, set.id)}
          disabled={set.done || !row.ghost.amount}
          accessibilityRole="button"
          accessibilityLabel={
            row.target ? `Apply target ${formatSet(row.target)}` : row.previous ? "Repeat previous set" : "No previous set"
          }
          style={styles.reference}
        >
          <Txt size={12} color={colors.inkMuted} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {row.previous ? `Prev ${formatSet(row.previous)}` : "No previous"}
          </Txt>
          {result ? (
            <Txt size={12} weight="semibold" color={result.color} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {result.text}
            </Txt>
          ) : (
            row.target &&
            !set.done && (
              <Txt size={12} weight="medium" color={colors.recoveryText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                Target {formatSet(row.target)}
              </Txt>
            )
          )}
        </Pressable>

        {input("weight", row.ghost.weight)}
        {input("amount", row.ghost.amount)}

        <Pressable
          onPress={() => toggleSet(exerciseId, set.id)}
          accessibilityRole="checkbox"
          accessibilityLabel={`${name} done`}
          accessibilityState={{ checked: set.done }}
          hitSlop={{ top: 4, bottom: 4, right: 8 }}
          style={styles.checkTarget}
        >
          <Animated.View style={[styles.check, set.done && styles.checkOn]}>
            <Check size={17} color={set.done ? colors.canvas : colors.inkMuted} strokeWidth={2.6} />
          </Animated.View>
        </Pressable>
      </Animated.View>

      {open && (
        <View style={styles.options}>
          {SET_TYPES.map((t) => (
            <Chip
              key={t.value}
              label={t.label}
              selected={t.value === set.type}
              onPress={() => {
                setSetType(exerciseId, set.id, t.value);
                setOpen(false);
              }}
            />
          ))}
          <View style={{ flex: 1 }} />
          <IconButton icon={Trash2} label={`Remove ${name}`} color={colors.danger} size={18} onPress={() => removeSet(exerciseId, set.id)} />
        </View>
      )}
    </View>
  );
}

export const SetRow = memo(SetRowImpl);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 52,
    borderRadius: radius.sm,
    paddingHorizontal: 4,
    transitionProperty: "backgroundColor",
    transitionDuration: "150ms",
  } as ViewStyle,
  type: { width: 30, minHeight: 48, alignItems: "center", justifyContent: "center" },
  reference: { flex: 1, minHeight: 48, justifyContent: "center", gap: 2 },
  input: {
    width: 62,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.elevated,
    color: colors.ink,
    fontFamily: fonts.semibold,
    fontSize: 16,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
    padding: 0,
  },
  inputDone: { backgroundColor: "transparent" },
  checkTarget: { width: 40, minHeight: 48, alignItems: "center", justifyContent: "center" },
  check: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.elevated,
    alignItems: "center",
    justifyContent: "center",
    transitionProperty: "backgroundColor",
    transitionDuration: "150ms",
  } as ViewStyle,
  checkOn: { backgroundColor: colors.recoveryText },
  options: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, paddingVertical: 6, paddingLeft: 4 },
});
