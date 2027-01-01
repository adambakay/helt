import { DEFAULT_SERVER_URL, normalizeServerUrl } from "@/lib/api";
import type { FoundSensor } from "@/lib/ble-hr";
import { type Connection, connectionStorage, readJson, writeJson, writeJsonOrThrow } from "@/lib/storage";
import { createStore } from "@/lib/store";

const KEY = "helt.settings.v1";

/** Preferences. The server URL and token are stored apart, see `connectionStorage`. */
interface Persisted {
  demoMode: boolean;
  hrSimulator: boolean;
  /** Last paired sensor, reconnected on launch */
  sensor: FoundSensor | null;
}

export interface Settings extends Persisted, Connection {
  /** True once a connection test has succeeded */
  connected: boolean;
  /** Set when the saved connection could not be read at launch */
  connectionError: string | null;
}

const defaults: Settings = {
  serverUrl: DEFAULT_SERVER_URL,
  token: null,
  connected: false,
  connectionError: null,
  demoMode: false,
  hrSimulator: false,
  sensor: null,
};

export const settings = createStore<Settings>(defaults);

const preferences = ({ demoMode, hrSimulator, sensor }: Persisted): Persisted => ({ demoMode, hrSimulator, sensor });

export async function loadSettings(): Promise<void> {
  const saved = await readJson<Partial<Persisted>>(KEY);
  const next = { ...defaults, ...preferences({ ...defaults, ...saved }) };
  try {
    const connection = await connectionStorage.get();
    if (connection) Object.assign(next, connection, { connected: true });
  } catch (err) {
    console.warn("Could not read the saved connection", err);
    next.connectionError = "The saved server connection could not be read. Restart the app or connect again.";
  }
  settings.set(next);
}

export async function updateSettings(patch: Partial<Persisted>): Promise<void> {
  settings.set(patch);
  await writeJson(KEY, preferences(settings.get()));
}

/**
 * Switches to a server. Rejects, and keeps the current connection, if it cannot be stored.
 * The app starts using the URL and token, together, only once both are on disk.
 */
export async function saveConnection(serverUrl: string, token: string | null): Promise<void> {
  const connection: Connection = { serverUrl: normalizeServerUrl(serverUrl), token };
  const live = { demoMode: false, hrSimulator: false };
  await writeJsonOrThrow(KEY, preferences({ ...settings.get(), ...live }));
  await connectionStorage.set(connection);
  settings.set({ ...connection, ...live, connected: true, connectionError: null });
}

/** `demo` uses synthetic data, `server` syncs, `none` has nothing set up yet. */
export type Mode = "demo" | "server" | "none";

export const modeOf = (s: Settings): Mode => (s.demoMode ? "demo" : s.connected ? "server" : "none");
export const currentMode = (): Mode => modeOf(settings.get());
/** Where workouts go now, or null when nothing may be uploaded. */
export const uploadTargetOf = (s: Settings): string | null => (modeOf(s) === "server" ? s.serverUrl : null);
