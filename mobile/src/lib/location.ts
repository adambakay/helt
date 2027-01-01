import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { colors } from "./theme";
import type { GpsFix } from "./gps";

const TASK = "helt-live-route";
let listener: ((fix: GpsFix) => void) | null = null;
let foreground: Location.LocationSubscription | null = null;

const deliver = (l: Location.LocationObject) =>
  listener?.({
    latitude: l.coords.latitude,
    longitude: l.coords.longitude,
    accuracy: l.coords.accuracy,
    at: l.timestamp,
  });

// Must be defined at module scope: the OS may deliver fixes before any screen mounts
if (Platform.OS !== "web") {
  TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TASK, async ({ data }) => {
    data?.locations?.forEach(deliver);
  });
}

const options: Location.LocationOptions = {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 1000,
  distanceInterval: 3,
};

/**
 * Starts GPS for a session. Uses background updates, which keep working with the screen
 * locked under "While using the app" permission because the user starts them in the
 * foreground. Falls back to foreground-only updates where that is unsupported (Expo Go, web).
 * Returns an error message, or null when tracking is on.
 */
export async function startLocation(onFix: (fix: GpsFix) => void): Promise<string | null> {
  await stopLocation();
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return "Location is off for Helt. Recording without distance.";
    listener = onFix;
    try {
      if (Platform.OS === "web") throw new Error("no background updates on web");
      await Location.startLocationUpdatesAsync(TASK, {
        ...options,
        activityType: Location.ActivityType.Fitness,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "Helt is recording",
          notificationBody: "Tracking distance and pace",
          notificationColor: colors.canvas,
          killServiceOnDestroy: true,
        },
      });
    } catch {
      foreground = await Location.watchPositionAsync(options, deliver);
    }
    return null;
  } catch {
    listener = null;
    return "GPS is not available. Recording without distance.";
  }
}

/** Also clears updates left running by a session whose app process was killed. */
export async function stopLocation(): Promise<void> {
  listener = null;
  foreground?.remove();
  foreground = null;
  if (Platform.OS === "web") return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch {
    // Nothing was running
  }
}
