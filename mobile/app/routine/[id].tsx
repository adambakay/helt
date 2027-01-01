import { useLocalSearchParams, useRouter } from "expo-router";
import { Pencil, Play } from "lucide-react-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { restLabel } from "@/components/ExerciseCard";
import { ModalHeader, Screen } from "@/components/Screen";
import { clearForNewSession } from "@/components/SessionBar";
import { TargetStrip } from "@/components/TargetStrip";
import { Button, Card, IconButton, Txt } from "@/components/ui";
import { formatDay } from "@/lib/dates";
import { formatSet, isWorking, lookupHistory } from "@/lib/history";
import { computeTarget } from "@/lib/overload";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { data, routinesOf } from "@/state/data";
import { DEFAULT_REST_SEC, startWorkout } from "@/state/workout";

/** Routine preview: last session and next target for every lift, before starting. */
export default function RoutinePreview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bootstrap = useStore(data, (s) => s.bootstrap);
  const history = useStore(data, (s) => s.history);
  const routine = routinesOf(bootstrap).find((r) => r.id === id);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/train"));

  if (!routine) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas }}>
        <ModalHeader title="Routine" onClose={close} />
        <Screen topInset={false}>
          <Txt color={colors.inkSecondary}>This routine no longer exists.</Txt>
        </Screen>
      </View>
    );
  }

  const start = async () => {
    if (!(await clearForNewSession())) return;
    startWorkout(routine);
    router.replace("/active-workout");
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ModalHeader
        title={routine.name}
        onClose={close}
        right={
          <IconButton
            icon={Pencil}
            size={18}
            label="Edit routine"
            onPress={() => router.push({ pathname: "/routine-editor", params: { id: routine.id } })}
          />
        }
      />
      <Screen topInset={false}>
        {routine.notes && (
          <Txt size={14} color={colors.inkSecondary} style={{ lineHeight: 20 }}>
            {routine.notes}
          </Txt>
        )}
        {routine.exercises.map((e, i) => {
          const past = lookupHistory(history, e.name);
          const last = past?.sessions[0];
          return (
            <Card key={`${e.name}-${i}`} style={{ gap: 10 }}>
              <View style={{ gap: 3 }}>
                <Txt size={16} weight="semibold">
                  {e.name}
                </Txt>
                <Txt size={12} color={colors.inkMuted}>
                  {e.targetSets} × {e.targetReps} · {restLabel(e.restSec ?? DEFAULT_REST_SEC)}
                </Txt>
              </View>
              {last && (
                <Txt size={13} color={colors.inkSecondary} style={{ lineHeight: 19 }}>
                  {formatDay(last.date)}: {last.sets.filter(isWorking).map(formatSet).join(",  ")}
                </Txt>
              )}
              <TargetStrip target={computeTarget(e.name, past, e.targetReps)} />
            </Card>
          );
        })}
      </Screen>
      <View style={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16), borderTopWidth: 1, borderTopColor: colors.line }}>
        <Button label="Start workout" icon={Play} kind="primary" onPress={() => void start()} />
      </View>
    </View>
  );
}
