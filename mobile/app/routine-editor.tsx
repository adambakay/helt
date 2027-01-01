import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowDown, ArrowUp, Minus, Plus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { ChipRow, HOLD_RANGES, REP_RANGES, REST_OPTIONS } from "@/components/ExerciseCard";
import { ModalHeader, Screen } from "@/components/Screen";
import { Button, Card, Field, IconButton, Notice, Txt } from "@/components/ui";
import { confirm } from "@/lib/confirm";
import { formatClock } from "@/lib/dates";
import { exerciseProfile, findExercise } from "@/lib/exercises";
import { createId } from "@/lib/id";
import { defaultRange, formatRange, parseRepRange } from "@/lib/overload";
import { colors } from "@/lib/theme";
import type { RoutineExercise } from "@/lib/types";
import { data, deleteRoutine, routinesOf, saveRoutine } from "@/state/data";
import { pickExercises } from "@/state/picker";
import { DEFAULT_REST_SEC } from "@/state/workout";

type Draft = RoutineExercise & { key: string };

export default function RoutineEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const [original] = useState(() => routinesOf(data.get().bootstrap).find((r) => r.id === id));
  const [name, setName] = useState(original?.name ?? "");
  const [notes, setNotes] = useState(original?.notes ?? "");
  const [exercises, setExercises] = useState<Draft[]>(
    () => original?.exercises.map((e) => ({ ...e, key: createId("r") })) ?? [],
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (next: (all: Draft[]) => Draft[]) => {
    setDirty(true);
    setExercises(next);
  };
  const patch = (key: string, p: Partial<Draft>) => change((all) => all.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const move = (index: number, by: number) =>
    change((all) => {
      const next = [...all];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  const add = (names: string[]) =>
    change((all) =>
      [
        ...all,
        ...names.map((n): Draft => {
          const muscleGroup = findExercise(n)?.primary;
          return {
            key: createId("r"),
            name: n,
            ...(muscleGroup ? { muscleGroup } : {}),
            targetSets: 3,
            targetReps: formatRange(defaultRange(n)),
            restSec: DEFAULT_REST_SEC,
          };
        }),
      ].slice(0, 50),
    );

  const close = () => (router.canGoBack() ? router.back() : router.replace("/train"));
  const cancel = async () => {
    if (!dirty || (await confirm({ title: "Discard changes?", action: "Discard", destructive: true }))) close();
  };

  const save = async () => {
    if (saving) return;
    if (!name.trim()) return setError("Name the routine.");
    if (exercises.length === 0) return setError("Add at least one exercise.");
    setSaving(true);
    setError(null);
    try {
      await saveRoutine({
        ...(original ? { id: original.id } : {}),
        name: name.trim(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        exercises: exercises.map(({ key: _key, ...e }) => e),
      });
      close();
    } catch (err) {
      setError(`${err instanceof Error ? err.message : "Saving failed"}. Your changes are still here.`);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!original) return;
    const ok = await confirm({
      title: `Delete ${original.name}?`,
      message: "Logged workouts stay in your history.",
      action: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      await deleteRoutine(original.id);
      router.dismissTo("/train");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deleting failed");
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ModalHeader
        title={original ? "Edit routine" : "New routine"}
        onClose={() => void cancel()}
        right={<Button label={saving ? "Saving…" : "Save"} compact kind="primary" disabled={saving} onPress={() => void save()} />}
      />
      <Screen topInset={false}>
        {error && <Notice tone="danger">{error}</Notice>}
        <Field
          label="Name"
          value={name}
          maxLength={80}
          placeholder="Push A"
          onChangeText={(v) => {
            setDirty(true);
            setName(v);
          }}
        />
        <Field
          label="Notes"
          value={notes}
          maxLength={500}
          multiline
          placeholder="Optional"
          onChangeText={(v) => {
            setDirty(true);
            setNotes(v);
          }}
        />
        {exercises.map((e, i) => {
          const timed = exerciseProfile(e.name).tracking === "duration" || parseRepRange(e.targetReps)?.unit === "sec";
          return (
            <Card key={e.key} style={{ gap: 12, paddingTop: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", marginRight: -10 }}>
                <Txt size={15} weight="semibold" style={{ flex: 1 }}>
                  {e.name}
                </Txt>
                <IconButton icon={ArrowUp} size={17} label={`Move ${e.name} up`} disabled={i === 0} onPress={() => move(i, -1)} />
                <IconButton icon={ArrowDown} size={17} label={`Move ${e.name} down`} disabled={i === exercises.length - 1} onPress={() => move(i, 1)} />
                <IconButton icon={Trash2} size={17} color={colors.danger} label={`Remove ${e.name}`} onPress={() => change((all) => all.filter((x) => x.key !== e.key))} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Txt size={13} color={colors.inkSecondary} style={{ flex: 1 }}>
                  Working sets
                </Txt>
                <IconButton icon={Minus} size={18} label="Fewer sets" disabled={e.targetSets <= 1} onPress={() => patch(e.key, { targetSets: e.targetSets - 1 })} />
                <Txt size={17} weight="semibold" style={{ minWidth: 28, textAlign: "center" }}>
                  {e.targetSets}
                </Txt>
                <IconButton icon={Plus} size={18} label="More sets" disabled={e.targetSets >= 20} onPress={() => patch(e.key, { targetSets: e.targetSets + 1 })} />
              </View>
              <ChipRow
                label={timed ? "Hold range" : "Rep range. Load goes up once every set reaches the top"}
                options={timed ? HOLD_RANGES : REP_RANGES}
                value={e.targetReps}
                onChange={(targetReps) => patch(e.key, { targetReps })}
              />
              <ChipRow
                label="Rest"
                options={REST_OPTIONS}
                value={e.restSec ?? DEFAULT_REST_SEC}
                format={(v) => (v === 0 ? "Off" : formatClock(v))}
                onChange={(restSec) => patch(e.key, { restSec })}
              />
            </Card>
          );
        })}
        <Button
          label="Add exercise"
          icon={Plus}
          onPress={() => {
            pickExercises(add);
            router.push("/exercise-picker");
          }}
        />
        {original && <Button label="Delete routine" kind="danger" icon={Trash2} disabled={saving} onPress={() => void remove()} />}
      </Screen>
    </KeyboardAvoidingView>
  );
}
