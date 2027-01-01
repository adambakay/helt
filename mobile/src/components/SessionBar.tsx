import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { confirm } from "@/lib/confirm";
import { formatClock } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { activeMs, discardLive, live } from "@/state/live";
import { discardWorkout, workout } from "@/state/workout";
import { HrPill } from "./HrPill";
import { Press, Txt, useNow } from "./ui";

/** Sits above the tab bar while a session runs, so it is one tap away from every tab. */
export function SessionBar() {
  const router = useRouter();
  const draft = useStore(workout, (s) => s.draft);
  const session = useStore(live, (s) => s.session);
  const now = useNow(1000, Boolean(draft || session));
  if (!draft && !session) return null;
  const title = session?.title ?? draft!.title;
  const ms = session ? activeMs(session, now) : now - draft!.startedAt;
  const paused = session?.runningSince === null;
  return (
    <View style={styles.bar}>
      <Press
        onPress={() => router.push(session ? "/live-session" : "/active-workout")}
        accessibilityLabel={`Return to ${title}`}
        style={styles.main}
      >
        <View>
          <Txt size={14} weight="semibold" numberOfLines={1}>
            {title}
          </Txt>
          <Txt size={12} color={paused ? colors.mustard : colors.recoveryText}>
            {formatClock(ms / 1000)}
            {paused ? " · Paused" : ""}
          </Txt>
        </View>
        <ChevronRight size={18} color={colors.inkMuted} />
      </Press>
      <HrPill />
    </View>
  );
}

/** One session at a time: resolves true once nothing else is running. */
export async function clearForNewSession(): Promise<boolean> {
  const running = live.get().session?.title ?? workout.get().draft?.title;
  if (!running) return true;
  const discard = await confirm({
    title: `Discard ${running}?`,
    message: "It is still in progress and has not been saved.",
    action: "Discard and start new",
    destructive: true,
  });
  if (!discard) return false;
  if (live.get().session) discardLive();
  if (workout.get().draft) discardWorkout();
  return true;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.elevated,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  main: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
});
