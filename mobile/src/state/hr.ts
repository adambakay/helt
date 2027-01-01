import { NativeModules, PermissionsAndroid, Platform } from "react-native";
import { type BleAdapter, BleHrClient, type BleHrState, type FoundSensor } from "@/lib/ble-hr";
import { type HrIntensity, type HrSample, type HrSource, nextSimulatedBpm } from "@/lib/session-hr";
import { createStore } from "@/lib/store";
import { settings, updateSettings } from "./settings";

/** A reading older than this is shown as "no signal" */
const STALE_MS = 8_000;

/** Checked without creating a BleManager, because creating one triggers the iOS prompt */
const hasNativeBle = Platform.OS !== "web" && Boolean(NativeModules.BlePlx);

export interface HrState {
  ble: BleHrState;
  /** Current reading, or null when there is no fresh signal */
  bpm: number | null;
  source: HrSource | null;
}

const initialBle: BleHrState = {
  status: hasNativeBle ? "idle" : "unavailable",
  found: [],
  device: null,
  battery: null,
  contactLost: false,
  error: null,
};

export const hr = createStore<HrState>({ ble: initialBle, bpm: null, source: null });

const listeners = new Set<(sample: HrSample) => void>();
let lastAt = 0;

/** Live samples, about one per second while a sensor or the simulator runs. */
export function onHrSample(listener: (sample: HrSample) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(bpm: number, source: HrSource): void {
  lastAt = Date.now();
  hr.set({ bpm: Math.round(bpm), source });
  for (const l of [...listeners]) l({ bpm, at: lastAt, source });
}

async function requestPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return true; // iOS asks when the manager starts
  const P = PermissionsAndroid.PERMISSIONS;
  const needed = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(needed);
  return needed.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

const client = new BleHrClient({
  loadAdapter: () => {
    if (!hasNativeBle) return null;
    // Required lazily: the package throws on construction when its native half is missing
    const { BleManager } = require("react-native-ble-plx") as typeof import("react-native-ble-plx");
    return new BleManager() as unknown as BleAdapter;
  },
  requestPermission,
  onState: (ble) => {
    const was = hr.get().ble.status;
    hr.set({ ble });
    if (was === "connected" && ble.status !== "connected" && hr.get().source === "sensor") {
      hr.set({ bpm: null, source: null });
    }
    if (ble.status === "connected" && was !== "connected") void updateSettings({ sensor: ble.device });
  },
  onMeasurement: (m) => {
    // 0 and other impossible values are what sensors send before they lock on
    if (m.contact !== "lost" && m.bpm >= 25 && m.bpm <= 250) emit(m.bpm, "sensor");
  },
});

export const scanSensors = () => client.scan();
export const stopScan = () => client.stopScan();
export const connectSensor = (sensor: FoundSensor) => client.connect(sensor);

export async function disconnectSensor(): Promise<void> {
  await client.disconnect();
  await updateSettings({ sensor: null });
}

let intensity: HrIntensity = "rest";
/** Lets the simulator follow what the user is doing. */
export function setSimulatedIntensity(next: HrIntensity): void {
  intensity = next;
}

let tick = 0;
let simulated: number | null = null;

/** Starts the 1 Hz loop behind the simulator and the stale-signal check. Call once. */
export function startHr(): void {
  setInterval(() => {
    const { ble, bpm, source } = hr.get();
    const simulate = settings.get().hrSimulator && ble.status !== "connected";
    if (simulate) {
      simulated = nextSimulatedBpm(simulated, tick++, intensity);
      emit(simulated, "simulator");
    } else if (bpm !== null && (source === "simulator" || Date.now() - lastAt > STALE_MS)) {
      simulated = null;
      hr.set({ bpm: null, source: null });
    }
  }, 1000);
  const { sensor } = settings.get();
  if (sensor && hasNativeBle) void client.connect(sensor);
}
