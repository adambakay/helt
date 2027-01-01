import { beforeEach, describe, expect, it, vi } from "vitest";
import { ack, payload } from "./helpers";

/** Stand-ins for native storage that survive a module reload, like a phone's disk. */
const disk = vi.hoisted(() => ({
  async: new Map<string, string>(),
  secure: new Map<string, string>(),
  failAsync: false,
  failSecure: false,
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => disk.async.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (disk.failAsync) throw new Error("disk full");
      disk.async.set(k, v);
    },
    removeItem: async (k: string) => void disk.async.delete(k),
  },
}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (k: string) => {
    if (disk.failSecure) throw new Error("keychain locked");
    return disk.secure.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    if (disk.failSecure) throw new Error("keychain locked");
    disk.secure.set(k, v);
  },
}));

const A = "https://a.dev";
const B = "https://b.dev";

/** Starts the app's state layer as a fresh process would. */
async function launch() {
  vi.resetModules();
  const state = await import("../../state/settings");
  await state.loadSettings();
  return state;
}

beforeEach(() => {
  disk.async.clear();
  disk.secure.clear();
  disk.failAsync = disk.failSecure = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("saved connection", () => {
  it("stores the normalized URL and the token in one secure record", async () => {
    const { saveConnection } = await launch();
    await saveConnection("HTTPS://A.dev/", "token-a");
    expect([...disk.secure.values()].map((v) => JSON.parse(v))).toEqual([{ serverUrl: A, token: "token-a" }]);
    expect(JSON.stringify([...disk.async])).not.toMatch(/token-a|a\.dev/);

    const next = await launch();
    expect(next.settings.get()).toMatchObject({ serverUrl: A, token: "token-a", connected: true });
    expect(next.currentMode()).toBe("server");
  });

  it("keeps the old pair, in memory and on disk, when either write fails", async () => {
    const { saveConnection, settings } = await launch();
    await saveConnection(A, "token-a");
    for (const broken of ["failAsync", "failSecure"] as const) {
      disk[broken] = true;
      await expect(saveConnection(B, "token-b")).rejects.toThrow();
      disk[broken] = false;
      expect(settings.get()).toMatchObject({ serverUrl: A, token: "token-a" });
      expect((await launch()).settings.get()).toMatchObject({ serverUrl: A, token: "token-a" });
    }
  });

  it("reports an unreadable record and never falls back to a half connection", async () => {
    const { saveConnection } = await launch();
    await saveConnection(A, "token-a");
    disk.failSecure = true;
    expect((await launch()).settings.get()).toMatchObject({
      connected: false,
      token: null,
      connectionError: expect.any(String),
    });
    disk.failSecure = false;
    for (const key of disk.secure.keys()) disk.secure.set(key, "{broken");
    expect((await launch()).settings.get()).toMatchObject({ connected: false, token: null });
  });
});

describe("switching servers", () => {
  it("aborts the upload to the old server and never sends its workout to the new one", async () => {
    const { saveConnection } = await launch();
    const { data, loadData, submitWorkout, syncQueue } = await import("../../state/data");
    const posts: { url: string; token: string; id: string; signal: AbortSignal }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method !== "POST") throw new TypeError("offline");
      const body = JSON.parse(init.body as string);
      const token = (init.headers as Record<string, string>).Authorization;
      posts.push({ url, token, id: body.clientId, signal: init.signal! });
      if (url.startsWith(B)) return new Response(JSON.stringify({ workout: await ack(body) }), { status: 201 });
      return new Promise((_resolve, reject) =>
        init.signal!.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    });
    try {
      // Recorded before any server was set up: goes to the first one that is connected
      await submitWorkout(payload("early"));
      expect(data.get().queue[0].destinationServerUrl).toBeNull();
      await saveConnection(A, "token-a");
      await loadData();
      expect(data.get().queue[0].destinationServerUrl).toBe(A);
      void syncQueue();
      await vi.waitFor(() => expect(posts).toHaveLength(1));

      await saveConnection(B, "token-b");
      expect(posts[0].signal.aborted).toBe(true);
      await loadData();
      await submitWorkout(payload("later"));
      await vi.waitFor(() => expect(data.get().queue).toHaveLength(1));
      await syncQueue();

      expect(posts.map((p) => [p.url, p.token, p.id])).toEqual([
        [`${A}/api/workouts`, "Bearer token-a", "early"],
        [`${B}/api/workouts`, "Bearer token-b", "later"],
      ]);
      expect(data.get().queue).toMatchObject([{ destinationServerUrl: A, status: "pending", attempts: 0 }]);
      expect(data.get().syncing).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
