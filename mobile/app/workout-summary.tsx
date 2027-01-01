import { useRouter } from "expo-router";
import { View } from "react-native";
import { ModalHeader, Screen } from "@/components/Screen";
import { e1rmDeltaText } from "@/components/TargetStrip";
import { Button, Card, Notice, Tag, Txt } from "@/components/ui";
import { formatKg, formatSet } from "@/lib/history";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { data } from "@/state/data";
import { modeOf, settings } from "@/state/settings";
import { workout } from "@/state/workout";

export default function WorkoutSummary() {
  const router = useRouter();
  const summary = useStore(workout, (s) => s.summary);
  const pending = useStore(data, (s) => s.queue.length > 0);
  const mode = useStore(settings, modeOf);
  const close = () => router.dismissTo("/train");
  if (!summary) return <ModalHeader title="Workout" onClose={close} />;

  const stats = [
    ["Time", `${summary.durationMin} min`],
    ["Volume", `${summary.volumeKg.toLocaleString("en-US")} kg`],
    ["Sets", String(summary.workingSets)],
    ["Strain", summary.strain.toFixed(1)],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ModalHeader title={summary.title} onClose={close} />
      <Screen topInset={false}>
        <Card style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {stats.map(([label, value]) => (
            <View key={label} accessible style={{ gap: 3 }}>
              <Txt size={12} color={colors.inkMuted}>
                {label}
              </Txt>
              <Txt size={16} weight="semibold">
                {value}
              </Txt>
            </View>
          ))}
        </Card>
        {summary.simulatedHrDropped && <Notice>Simulated heart rate was left out of the saved workout.</Notice>}
        {summary.lifts.map((l, i) => {
          const delta = e1rmDeltaText(l.e1rmDelta);
          return (
            <Card key={`${l.name}-${i}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Txt size={15} weight="semibold" style={{ flex: 1 }}>
                  {l.name}
                </Txt>
                {l.pr && <Tag label="PR" color={colors.mustard} soft={colors.mustardSoft} />}
                {l.targeted > 0 && (
                  <Tag
                    label={`Target ${l.hit}/${l.targeted}`}
                    color={l.hit === l.targeted ? colors.recoveryText : colors.inkSecondary}
                    soft={l.hit === l.targeted ? colors.recoverySoft : colors.elevated}
                  />
                )}
              </View>
              <Txt size={13} color={colors.inkSecondary}>
                {l.bestSet && `Best ${formatSet(l.bestSet)}`}
                {l.e1rm !== null && ` · e1RM ${formatKg(l.e1rm)} kg`}
                {delta && (
                  <Txt size={13} weight="medium" color={(l.e1rmDelta ?? 0) > 0 ? colors.recoveryText : colors.inkMuted}>
                    {`  ${delta} vs last`}
                  </Txt>
                )}
              </Txt>
            </Card>
          );
        })}
        <Txt size={13} color={colors.inkMuted} style={{ textAlign: "center" }}>
          {mode === "demo"
            ? "Saved to demo data on this phone"
            : pending
              ? "Saved on this phone. It syncs when the server is reachable"
              : "Synced to Helt"}
        </Txt>
        <Button label="Done" kind="primary" onPress={close} />
      </Screen>
    </View>
  );
}
