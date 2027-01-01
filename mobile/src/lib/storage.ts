import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { normalizeServerUrl } from "./api";

export const storage = AsyncStorage;

export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Like `writeJson`, but rejects when the value could not be stored. */
export async function writeJsonOrThrow(key: string, value: unknown): Promise<void> {
  if (value === null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await writeJsonOrThrow(key, value);
  } catch (err) {
    console.warn(`Could not save ${key}`, err);
  }
}

const CONNECTION_KEY = "helt_connection";
const secure = Platform.OS !== "web";

export interface Connection {
  /** Normalized origin */
  serverUrl: string;
  token: string | null;
}

/**
 * The server URL and its API token, in one Keychain / Keystore record. One write replaces
 * both, so an interrupted save can never pair a token with another server. Web has no secure
 * storage and uses AsyncStorage. Both methods reject when storage fails.
 */
export const connectionStorage = {
  async get(): Promise<Connection | null> {
    const raw = secure
      ? await SecureStore.getItemAsync(CONNECTION_KEY)
      : await AsyncStorage.getItem(CONNECTION_KEY);
    if (raw === null) return null;
    const { serverUrl, token } = JSON.parse(raw) as Partial<Connection>;
    if (typeof serverUrl !== "string") throw new Error("The saved connection is damaged");
    return { serverUrl: normalizeServerUrl(serverUrl), token: typeof token === "string" ? token : null };
  },
  async set(connection: Connection): Promise<void> {
    const raw = JSON.stringify(connection);
    if (!secure) await AsyncStorage.setItem(CONNECTION_KEY, raw);
    else {
      // Readable after the first unlock, so a sync can finish while the phone is locked
      await SecureStore.setItemAsync(CONNECTION_KEY, raw, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    }
  },
};
