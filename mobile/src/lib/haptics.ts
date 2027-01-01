import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const run = (fn: () => Promise<void>) => {
  if (Platform.OS !== "web") void fn().catch(() => {});
};

/** One haptic per semantic event, always next to a visual change. */
export const haptics = {
  select: () => run(() => Haptics.selectionAsync()),
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
