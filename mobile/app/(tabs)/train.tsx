import { useRouter } from "expo-router";
import { ChevronRight, Play, Plus } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Screen } from "@/components/Screen";
import { clearForNewSession } from "@/components/SessionBar";
import { Button, Card, SectionTitle, Txt } from "@/components/ui";
import { formatDay } from "@/lib/dates";
import { type HistoryIndex, lookupHistory } from "@/lib/history";
import { computeTarget } from "@/lib/overload";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { Routine } from "@/lib/types";
import { data, refresh, routinesOf } from "@/state/data";
import { startWorkout } from "@/state/workout";

export default function Train() {
  const router = useRouter();
  const bootstrap = useStore(data, (s) => s.bootstrap);
  const history = useStore(data, (s) => s.history);
  const refreshing = useStore(data, (s) => s.refreshing);

  const start = async (routine?: Routine) => {
    if (!(await clearForNewSession())) return;
    startWorkout(routine);
    router.push("/active-workout");
  };

  return (
    <Screen
      title="Train"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh({ full: true })}
          tintColor={colors.inkSecondary}
        />
      }
    >
      <Button label="Start empty workout" icon={Play} kind="primary" onPress={() => void start()} />
      <SectionTitle
        right={<Button label="New routine" icon={Plus} compact onPress={() => router.push("/routine-editor")} />}
      >
        Routines
      </SectionTitle>
      {routinesOf(bootstrap).map((routine) => (
        <RoutineCard key={routine.id} routine={routine} history={history} onStart={() => void start(routine)} />
      ))}
    </Screen>
  );
}

function RoutineCard({
  routine,
  history,
  onStart,
}: {
  routine: Routine;
  history: HistoryIndex;
  onStart: () => void;
}) {
  const router = useRouter();
  const { loadUps, lastDate } = useMemo(() => {
    let count = 0;
    let last: string | null = null;
    for (const e of routine.exercises) {
      const target = computeTarget(e.name, lookupHistory(history, e.name), e.targetReps);
      if (target?.kind === "add_load") count += 1;
      if (target && (!last || target.lastDate > last)) last = target.lastDate;
    }
    return { loadUps: count, lastDate: last };
  }, [routine, history]);

  return (
    <Card style={{ padding: 0 }}>
      <Pressable
        onPress={() => router.push({ pathname: "/routine/[id]", params: { id: routine.id } })}
        accessibilityRole="button"
        accessibilityLabel={`${routine.name}. View targets`}
        style={styles.body}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Txt size={16} weight="semibold" numberOfLines={1}>
            {routine.name}
          </Txt>
          <Txt size={13} color={colors.inkSecondary} numberOfLines={2} style={{ lineHeight: 18 }}>
            {routine.exercises.map((e) => e.name).join(", ")}
          </Txt>
        </View>
        <ChevronRight size={18} color={colors.inkMuted} />
      </Pressable>
      <View style={styles.footer}>
        <View style={{ flex: 1 }}>
          {loadUps > 0 && (
            <Txt size={12} weight="medium" color={colors.recoveryText}>
              {loadUps} {loadUps === 1 ? "lift" : "lifts"} ready for more load
            </Txt>
          )}
          <Txt size={12} color={colors.inkMuted}>
            {lastDate ? `These lifts last trained ${formatDay(lastDate)}` : `${routine.exercises.length} ${routine.exercises.length === 1 ? "exercise" : "exercises"}`}
          </Txt>
        </View>
        <Button label="Start" compact kind="primary" onPress={onStart} accessibilityLabel={`Start ${routine.name}`} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, paddingBottom: 10 },
  footer: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 14 },
});
