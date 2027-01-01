import { Alert, Platform } from "react-native";

/** Native confirmation dialog. React Native's Alert does nothing on web, so web uses its own. */
export function confirm(options: {
  title: string;
  message?: string;
  action: string;
  destructive?: boolean;
}): Promise<boolean> {
  const { title, message, action, destructive } = options;
  if (Platform.OS === "web") {
    return Promise.resolve(window.confirm([title, message].filter(Boolean).join("\n\n")));
  }
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: action, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}
