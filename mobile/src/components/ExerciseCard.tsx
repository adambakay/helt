import { Plus, SlidersHorizontal, Trash2 } from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { confirm } from "@/lib/confirm";
import { formatClock } from "@/lib/dates";
import { findExercise } from "@/lib/exercises";
import type { HistoryIndex } from "@/lib/history";
import { defaultRange, formatRange, parseRepRange } from "@/lib/overload";
import { colors } from "@/lib/theme";
import {
  addSet,
  applyTarget,
  type DraftExercise,
  exerciseModel,
  removeExercise,
  setRestSec,
  setTargetReps,
} from "@/state/workout";
import { SetRow } from "./SetRow";
import { TargetStrip } from "./TargetStrip";
import { Button, Card, Chip, IconButton, Txt } from "./ui";

export const REP_RANGES = ["3-5", "5-8", "6-10", "8-12", "10-15", "12-20"];
export const HOLD_RANGES = ["20-30s", "30-45s", "45-60s", "60-90s"];
export const REST_OPTIONS = [0, 60, 90, 120, 150, 180, 240];

export const restLabel = (sec: number) => (sec === 0 ? "No rest timer" : `Rest ${formatClock(sec)}`);

export function ChipRow<T extends string | number>({
  label,
  options,
  value,
  format = String,
  onChange,
}: {
  label: string;
  options: T[];
  value: T;
  format?: (value: T) => string;
  onChange: (value: T) => void;
}) {
  // A custom value from the web app or a routine stays visible and selectable
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <View style={{ gap: 6 }}>
      <Txt size={12} color={colors.inkMuted}>
        {label}
      </Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {all.map((o) => (
          <Chip key={o} label={format(o)} selected={o === value} onPress={() => onChange(o)} />
        ))}
      </ScrollView>
    </View>
  );
}

function ExerciseCardImpl({
  exercise,
  history,
  historyComplete,
}: {
  exercise: DraftExercise;
  history: HistoryIndex;
  historyComplete: boolean;
}) {
  const [options, setOptions] = useState(false);
  const model = useMemo(() => exerciseModel(exercise, history), [exercise, history]);
  const info = findExercise(exercise.name);
  const range =
    exercise.targetReps ?? formatRange(exercise.timed ? { lo: 30, hi: 60, unit: "sec" } : defaultRange(exercise.name));
  const open = exercise.sets.some((s, i) => !s.done && model.rows[i].target);
  let number = 0;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={16} weight="semibold" accessibilityRole="header">
            {exercise.name}
          </Txt>
          <Txt size={12} color={colors.inkMuted}>
            {[
              info?.primary,
              parseRepRange(range)?.unit === "reps" && /[\d+]$/.test(range) ? `${range} reps` : range,
              restLabel(exercise.restSec),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
        </View>
        <IconButton
          icon={SlidersHorizontal}
          label={`${exercise.name} options`}
          size={18}
          onPress={() => setOptions(!options)}
        />
      </View>

      {options && (
        <View style={{ gap: 12, paddingBottom: 4 }}>
          <ChipRow
            label={exercise.timed ? "Hold range" : "Rep range"}
            options={exercise.timed ? HOLD_RANGES : REP_RANGES}
            value={range}
            onChange={(v) => setTargetReps(exercise.id, v)}
          />
          <ChipRow
            label="Rest after each set"
            options={REST_OPTIONS}
            value={exercise.restSec}
            format={(v) => (v === 0 ? "Off" : formatClock(v))}
            onChange={(v) => setRestSec(exercise.id, v)}
          />
          <Button
            label="Remove exercise"
            kind="danger"
            icon={Trash2}
            compact
            style={{ alignSelf: "flex-start" }}
            onPress={async () => {
              const logged = exercise.sets.some((s) => s.done);
              if (
                !logged ||
                (await confirm({
                  title: `Remove ${exercise.name}?`,
                  message: "Its logged sets are deleted.",
                  action: "Remove",
                  destructive: true,
                }))
              ) {
                removeExercise(exercise.id);
              }
            }}
          />
        </View>
      )}

      <TargetStrip target={model.target} onApply={open ? () => applyTarget(exercise.id) : undefined} />

      <View>
        <View style={styles.columns}>
          <Txt size={11} color={colors.inkMuted} style={{ width: 30, textAlign: "center" }}>
            Set
          </Txt>
          <Txt size={11} color={colors.inkMuted} style={{ flex: 1 }}>
            Previous / target
          </Txt>
          <Txt size={11} color={colors.inkMuted} style={styles.inputColumn}>
            kg
          </Txt>
          <Txt size={11} color={colors.inkMuted} style={styles.inputColumn}>
            {exercise.timed ? "sec" : "reps"}
          </Txt>
          <View style={{ width: 40 }} />
        </View>
        {exercise.sets.map((set, i) => {
          if (set.type !== "warmup") number += 1;
          return (
            <SetRow
              key={set.id}
              exerciseId={exercise.id}
              set={set}
              number={number}
              row={model.rows[i]}
              timed={exercise.timed}
              historyComplete={historyComplete}
            />
          );
        })}
      </View>

      <Button label="Add set" icon={Plus} compact onPress={() => addSet(exercise.id)} />
    </Card>
  );
}

export const ExerciseCard = memo(ExerciseCardImpl);

const styles = StyleSheet.create({
  card: { padding: 12, gap: 10 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginRight: -6, marginTop: -2 },
  columns: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, height: 22 },
  inputColumn: { width: 62, textAlign: "center" },
});
