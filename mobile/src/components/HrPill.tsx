import { useRouter } from "expo-router";
import { Heart } from "lucide-react-native";
import { StyleSheet } from "react-native";
import { zoneColor } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { colors, radius } from "@/lib/theme";
import { hr } from "@/state/hr";
import { Press, Txt } from "./ui";

/** Live heart rate. Tap opens the sensor sheet. */
export function HrPill() {
  const router = useRouter();
  const bpm = useStore(hr, (s) => s.bpm);
  const source = useStore(hr, (s) => s.source);
  const status = useStore(hr, (s) => s.ble.status);
  const color = bpm === null ? colors.inkMuted : zoneColor(bpm);
  const label =
    bpm !== null
      ? String(bpm)
      : status === "connecting" || status === "reconnecting"
        ? "Connecting"
        : status === "connected"
          ? "No signal"
          : "Connect";
  return (
    <Press
      onPress={() => router.push("/sensor")}
      hitSlop={8}
      accessibilityLabel={bpm === null ? `Heart rate: ${label}` : `Heart rate ${bpm}. Change sensor`}
      style={styles.pill}
    >
      <Heart size={14} color={color} fill={bpm === null ? "none" : color} />
      <Txt size={14} weight="semibold" color={bpm === null ? colors.inkSecondary : colors.ink}>
        {label}
      </Txt>
      {source === "simulator" && (
        <Txt size={11} weight="medium" color={colors.mustard}>
          SIM
        </Txt>
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.line,
  },
});
