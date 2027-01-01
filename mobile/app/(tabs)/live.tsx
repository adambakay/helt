import { useRouter } from "expo-router";
import { MapPin, Play } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { HrPill } from "@/components/HrPill";
import { Screen } from "@/components/Screen";
import { clearForNewSession } from "@/components/SessionBar";
import { Button, Card, Segments, Txt } from "@/components/ui";
import { CARDIO_OPTIONS, type LiveOption, RECOVERY_OPTIONS } from "@/lib/catalog";
import { haptics } from "@/lib/haptics";
import { colors, radius } from "@/lib/theme";
import { startLive } from "@/state/live";

type LiveMode = "cardio" | "recovery";

export default function Live() {
  const router = useRouter();
  const [mode, setMode] = useState<LiveMode>("cardio");
  const [choice, setChoice] = useState<Record<LiveMode, LiveOption>>({
    cardio: CARDIO_OPTIONS[0],
    recovery: RECOVERY_OPTIONS[0],
  });
  const [gps, setGps] = useState(true);
  const selected = choice[mode];
  const options = mode === "cardio" ? CARDIO_OPTIONS : RECOVERY_OPTIONS;

  const start = async () => {
    if (!(await clearForNewSession())) return;
    startLive(selected, selected.gps && gps);
    router.push("/live-session");
  };

  return (
    <Screen title="Live" right={<HrPill />}>
      <Segments
        options={[
          { value: "cardio", label: "Cardio" },
          { value: "recovery", label: "Recovery" },
        ]}
        value={mode}
        onChange={setMode}
      />
      <View style={styles.grid} accessibilityRole="radiogroup">
        {options.map((o) => {
          const on = o.key === selected.key;
          return (
            <Pressable
              key={o.key}
              onPress={() => {
                haptics.select();
                setChoice({ ...choice, [mode]: o });
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.option, on && styles.optionOn]}
            >
              <Txt size={14} weight="medium" color={on ? colors.ink : colors.inkSecondary}>
                {o.title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      {selected.gps && (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <MapPin size={18} color={colors.inkMuted} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={15} weight="medium">
              GPS distance
            </Txt>
            <Txt size={12} color={colors.inkMuted}>
              Distance, pace and 1 km splits. The route itself is not stored.
            </Txt>
          </View>
          <Switch
            value={gps}
            onValueChange={setGps}
            accessibilityLabel="GPS distance"
            trackColor={{ true: colors.recovery, false: colors.pressed }}
            thumbColor={colors.ink}
          />
        </Card>
      )}
      <Txt size={13} color={colors.inkMuted} style={{ lineHeight: 19 }}>
        {mode === "recovery"
          ? "Recovery sessions are logged as habits and add no strain."
          : selected.activityType === "walking"
            ? "Casual walks add a quarter of the usual strain."
            : "Strain builds from your time in each heart rate zone."}
      </Txt>
      <Button label={`Start ${selected.title}`} icon={Play} kind="primary" onPress={() => void start()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 50,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  optionOn: { backgroundColor: colors.elevated, borderColor: colors.ink },
});
