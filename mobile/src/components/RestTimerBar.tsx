import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { formatClock } from "@/lib/dates";
import { colors } from "@/lib/theme";
import { adjustRest, type RestTimer, skipRest } from "@/state/workout";
import { Button, Txt, useNow } from "./ui";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const ENTER = FadeInDown.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
const EXIT = FadeOutDown.duration(160).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

/** Countdown between sets. The bar drains on the UI thread; the clock reads wall time. */
export function RestTimerBar({ rest }: { rest: RestTimer }) {
  const now = useNow(250);
  const left = Math.max(0, rest.endsAt - now);
  const progress = useSharedValue(1);

  useEffect(() => {
    const total = Math.max(1, rest.endsAt - rest.startedAt);
    const remaining = Math.max(0, rest.endsAt - Date.now());
    progress.set(Math.min(1, remaining / total));
    // It reports real time, so it keeps running with reduced motion
    progress.set(withTiming(0, { duration: remaining, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(progress);
  }, [rest, progress]);

  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.get() }] }));

  return (
    <Animated.View entering={ENTER} exiting={EXIT} style={styles.bar} accessibilityLabel="Rest timer">
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fill]} />
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Txt size={11} color={colors.inkMuted}>
            Rest
          </Txt>
          <Txt size={22} weight="semibold" accessibilityLiveRegion="none">
            {formatClock(Math.ceil(left / 1000))}
          </Txt>
        </View>
        <Button label="−15s" compact onPress={() => adjustRest(-15)} accessibilityLabel="15 seconds less rest" />
        <Button label="+15s" compact onPress={() => adjustRest(15)} accessibilityLabel="15 seconds more rest" />
        <Button label="Skip" compact kind="primary" onPress={skipRest} accessibilityLabel="Skip rest" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.line },
  track: { height: 3, backgroundColor: colors.elevated, overflow: "hidden" },
  fill: { ...StyleSheet.absoluteFill, backgroundColor: colors.recoveryText, transformOrigin: "left" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
});
