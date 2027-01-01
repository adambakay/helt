import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { ChevronDown, Plus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ExerciseCard } from "@/components/ExerciseCard";
import { HrPill } from "@/components/HrPill";
import { RestTimerBar } from "@/components/RestTimerBar";
import { Button, IconButton, Notice, Txt, useNow } from "@/components/ui";
import { confirm } from "@/lib/confirm";
import { formatClock } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { colors, fonts } from "@/lib/theme";
import { data } from "@/state/data";
import { pickExercises } from "@/state/picker";
import { addExercises, discardWorkout, draftTotals, finishWorkout, setTitle, workout, type WorkoutDraft } from "@/state/workout";

export default function ActiveWorkout() {
  const draft = useStore(workout, (s) => s.draft);
  const router = useRouter();
  const finished = useRef(false);

  // Opened without a running workout, for example through an old link
  useEffect(() => {
    if (!draft && !finished.current) router.replace("/train");
  }, [draft, router]);

  if (!draft) return null;
  return <Logger draft={draft} onLeave={() => (finished.current = true)} />;
}

function Logger({ draft, onLeave }: { draft: WorkoutDraft; onLeave: () => void }) {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const history = useStore(data, (s) => s.history);
  const historyComplete = useStore(data, (s) => s.historyComplete);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totals = draftTotals(draft);

  const leave = () => (router.canGoBack() ? router.back() : router.replace("/train"));
  const discard = async () => {
    if (
      await confirm({
        title: "Discard workout?",
        message: totals.done ? `${totals.done} logged sets are deleted.` : undefined,
        action: "Discard",
        destructive: true,
      })
    ) {
      onLeave();
      leave();
      discardWorkout();
    }
  };

  const finish = async () => {
    if (saving) return;
    if (totals.done === 0) {
      setError("Check off at least one set before finishing.");
      return;
    }
    if (
      totals.open > 0 &&
      !(await confirm({
        title: "Finish workout?",
        message: `${totals.open} unchecked ${totals.open === 1 ? "set is" : "sets are"} left out.`,
        action: "Finish",
      }))
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    onLeave();
    try {
      await finishWorkout();
      router.replace("/workout-summary");
    } catch {
      setSaving(false);
      setError("This phone could not store the workout. Free up some space and finish again.");
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.top, { paddingTop: insets.top + 4 }]}>
        <View style={styles.topRow}>
          <IconButton icon={ChevronDown} label="Minimize workout" onPress={leave} size={24} />
          <TextInput
            defaultValue={draft.title}
            onChangeText={setTitle}
            maxLength={120}
            accessibilityLabel="Workout name"
            maxFontSizeMultiplier={1.2}
            style={styles.title}
          />
          <Button label={saving ? "Saving…" : "Finish"} compact kind="primary" disabled={saving} onPress={() => void finish()} />
        </View>
        <View style={styles.telemetry}>
          <Elapsed startedAt={draft.startedAt} />
          <Stat label="Volume" value={`${totals.volumeKg.toLocaleString("en-US")} kg`} />
          <Stat label="Sets" value={String(totals.workingSets)} />
          <HrPill />
        </View>
      </View>

      <FlatList
        data={draft.exercises}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => <ExerciseCard exercise={item} history={history} historyComplete={historyComplete} />}
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        // Cards hold text inputs; unmounting one off screen would drop its focus
        removeClippedSubviews={false}
        ListHeaderComponent={error ? <Notice tone="danger">{error}</Notice> : undefined}
        ListEmptyComponent={
          <Txt size={14} color={colors.inkSecondary} style={{ textAlign: "center", paddingVertical: 32, lineHeight: 20 }}>
            Add an exercise to start. Lifts you have logged before come with a target.
          </Txt>
        }
        ListFooterComponent={
          <View style={{ gap: 10 }}>
            <Button
              label="Add exercise"
              icon={Plus}
              onPress={() => {
                pickExercises(addExercises);
                router.push("/exercise-picker");
              }}
            />
            <Button label="Discard workout" kind="plain" onPress={() => void discard()} />
          </View>
        }
      />
      {draft.rest && <RestTimerBar rest={draft.rest} />}
      <View style={{ height: insets.bottom, backgroundColor: draft.rest ? colors.card : colors.canvas }} />
    </KeyboardAvoidingView>
  );
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const now = useNow();
  return <Stat label="Time" value={formatClock((now - startedAt) / 1000)} />;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={{ gap: 1 }}>
      <Txt size={11} color={colors.inkMuted} maxFontSizeMultiplier={1.2}>
        {label}
      </Txt>
      <Txt size={15} weight="semibold" maxFontSizeMultiplier={1.2}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10, backgroundColor: colors.canvas },
  topRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 4, paddingRight: 14 },
  title: { flex: 1, minWidth: 0, minHeight: 44, color: colors.ink, fontFamily: fonts.semibold, fontSize: 17, padding: 0 },
  telemetry: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
});
