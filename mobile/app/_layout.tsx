import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_500Medium } from "@expo-google-fonts/dm-sans/500Medium";
import { DMSans_600SemiBold } from "@expo-google-fonts/dm-sans/600SemiBold";
import { useFonts } from "expo-font";
import * as Network from "expo-network";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import { colors } from "@/lib/theme";
import { belongsTo, data, loadData, refresh } from "@/state/data";
import { startHr } from "@/state/hr";
import { loadLive } from "@/state/live";
import { loadSettings, settings, uploadTargetOf } from "@/state/settings";
import { loadWorkout } from "@/state/workout";

void SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.canvas,
    card: colors.canvas,
    text: colors.ink,
    border: colors.line,
    primary: colors.ink,
  },
};

const RETRY_QUEUE_MS = 60_000;

/** Workouts for another server cannot be sent now, so they must not trigger retries. */
function hasPending(): boolean {
  const target = uploadTargetOf(settings.get());
  return data.get().queue.some((q) => q.status === "pending" && belongsTo(q, target));
}

let booting: Promise<void> | null = null;
/** Runs once per process, also when React remounts the root. */
function boot(): Promise<void> {
  booting ??= (async () => {
    await loadSettings();
    await loadData();
    await Promise.all([loadWorkout(), loadLive()]);
    startHr();
    void refresh();
  })();
  return booting;
}

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold });
  const [loaded, setLoaded] = useState(false);
  const reduced = useReducedMotion();
  const ready = loaded && (fontsReady || Boolean(fontError));

  useEffect(() => {
    boot()
      .catch((err) => console.error("Startup failed", err))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();

    // Three ways a stored workout gets sent: app opened, network back, or a slow retry
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const network = Network.addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      if (isConnected && isInternetReachable !== false && hasPending()) void refresh();
    });
    const retry = setInterval(() => {
      if (!data.get().syncing && AppState.currentState === "active" && hasPending()) void refresh();
    }, RETRY_QUEUE_MS);
    return () => {
      app.remove();
      network.remove();
      clearInterval(retry);
    };
  }, [ready]);

  if (!ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.canvas },
            animation: reduced ? "fade" : "default",
          }}
        >
          <Stack.Screen name="(tabs)" />
          {/* Swipe-down would hide a running session by accident */}
          <Stack.Screen name="active-workout" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
          <Stack.Screen name="live-session" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
          <Stack.Screen name="workout-summary" options={{ presentation: "fullScreenModal" }} />
          <Stack.Screen name="routine-editor" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
          <Stack.Screen name="exercise-picker" options={{ presentation: "fullScreenModal" }} />
          <Stack.Screen
            name="sensor"
            options={{
              presentation: "formSheet",
              sheetAllowedDetents: [0.6, 1],
              sheetGrabberVisible: true,
              contentStyle: { backgroundColor: colors.canvas },
            }}
          />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
