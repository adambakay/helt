import { ApiError, createApi } from "@/lib/api";
import { localDate } from "@/lib/dates";
import { demoBootstrap, demoWorkouts, workoutFromPayload } from "@/lib/demo";
import { type HistoryIndex, mergeHistory } from "@/lib/history";
import { createId } from "@/lib/id";
import { OfflineQueue, type QueuedWorkout } from "@/lib/offline-queue";
import { STARTER_ROUTINES } from "@/lib/starter-routines";
import { readJson, storage, writeJson } from "@/lib/storage";
import { createStore } from "@/lib/store";
import type { Bootstrap, Routine, Workout, WorkoutPayload } from "@/lib/types";
import { currentMode, settings, uploadTargetOf } from "./settings";

const CACHE_KEY = "helt.cache.v1";
const DEMO_KEY = "helt.demo.v1";
const HISTORY_TTL_MS = 12 * 3_600_000;

interface Cache {
  serverUrl: string;
  bootstrap: Bootstrap | null;
  bootstrapAt: number | null;
  fullHistory: HistoryIndex | null;
  fullHistoryAt: number | null;
}

export interface DataState {
  bootstrap: Bootstrap | null;
  /** Epoch ms of the last successful load */
  bootstrapAt: number | null;
  refreshing: boolean;
  error: string | null;
  queue: QueuedWorkout[];
  syncing: boolean;
  syncError: string | null;
  /** Exercise history including workouts that have not synced yet */
  history: HistoryIndex;
  /** False while only recent workouts are known, so "PR" would overclaim */
  historyComplete: boolean;
}

const empty = {
  bootstrap: null,
  bootstrapAt: null,
  refreshing: false,
  error: null,
  syncError: null,
  history: {},
  historyComplete: false,
};

export const data = createStore<DataState>({ ...empty, queue: [], syncing: false });

export const api = createApi(() => settings.get());

const queue = new OfflineQueue(
  storage,
  (payload, signal) => api.saveWorkout(payload, signal),
  () => uploadTargetOf(settings.get()),
  (items) => {
    data.set({ queue: items });
    rebuildHistory();
  },
);

let fullHistory: { index: HistoryIndex; at: number } | null = null;
let demo: { routines: Routine[] | null; workouts: Workout[] } = { routines: null, workouts: [] };
/** Bumped when the data source changes, so late answers from the old one are dropped */
let generation = 0;

const connectionKey = () => {
  const s = settings.get();
  return JSON.stringify([uploadTargetOf(s), s.token]);
};
let connection = connectionKey();
settings.subscribe(() => {
  const next = connectionKey();
  if (next === connection) return;
  connection = next;
  generation += 1;
  queue.cancel();
});

function rebuildHistory(): void {
  const mode = currentMode();
  if (mode === "demo") {
    data.set({ history: mergeHistory({}, [...demoWorkouts(), ...demo.workouts]), historyComplete: true });
    return;
  }
  const { bootstrap, queue: queued } = data.get();
  data.set({
    history: mergeHistory(fullHistory?.index ?? {}, [
      ...(bootstrap?.recentWorkouts ?? []),
      ...queued.map((q) => workoutFromPayload(q.payload)),
    ]),
    historyComplete: fullHistory !== null,
  });
}

function saveCache(): void {
  const { bootstrap, bootstrapAt } = data.get();
  const cache: Cache = {
    serverUrl: settings.get().serverUrl,
    bootstrap,
    bootstrapAt,
    fullHistory: fullHistory?.index ?? null,
    fullHistoryAt: fullHistory?.at ?? null,
  };
  void writeJson(CACHE_KEY, cache);
}

/** Workouts recorded before a server was set up go to the first one the user connects. */
async function loadQueue(): Promise<void> {
  await queue.load();
  const target = uploadTargetOf(settings.get());
  if (target) await queue.claimUnbound(target);
}

/** Loads local state for the current mode. Call at launch and after changing mode or server. */
export async function loadData(): Promise<void> {
  const gen = ++generation;
  fullHistory = null;
  data.set({ ...empty, syncing: false });
  const [cache, savedDemo] = await Promise.all([
    readJson<Cache>(CACHE_KEY),
    readJson<typeof demo>(DEMO_KEY),
    loadQueue().catch(() => data.set({ syncError: "Could not read saved workouts on this phone" })),
  ]);
  if (gen !== generation) return;
  if (savedDemo) demo = savedDemo;
  if (currentMode() === "server" && cache?.serverUrl === settings.get().serverUrl) {
    if (cache.fullHistory) fullHistory = { index: cache.fullHistory, at: cache.fullHistoryAt ?? 0 };
    data.set({ bootstrap: cache.bootstrap, bootstrapAt: cache.bootstrapAt });
  }
  rebuildHistory();
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong");

/** Sends queued workouts, then reloads the overview. `full` also reloads all lift history. */
export async function refresh({ full = false }: { full?: boolean } = {}): Promise<void> {
  const mode = currentMode();
  const gen = generation;
  if (mode === "none") return;
  if (mode === "demo") {
    data.set({
      bootstrap: demoBootstrap(localDate(), demo.routines, demo.workouts),
      bootstrapAt: Date.now(),
      error: null,
    });
    rebuildHistory();
    return;
  }

  data.set({ refreshing: true });
  try {
    await syncQueue();
    if (gen !== generation) return;
    const bootstrap = await api.bootstrap(localDate());
    if (gen !== generation) return;
    data.set({ bootstrap, bootstrapAt: Date.now(), error: null });
    rebuildHistory();
    saveCache();
    if (full || !fullHistory || Date.now() - fullHistory.at > HISTORY_TTL_MS) {
      const workouts = await api.workouts();
      if (gen !== generation) return;
      fullHistory = { index: mergeHistory({}, workouts), at: Date.now() };
      rebuildHistory();
      saveCache();
    }
  } catch (err) {
    if (gen === generation) data.set({ error: messageOf(err) });
  } finally {
    if (gen === generation) data.set({ refreshing: false });
  }
}

/** Resends queued workouts. Does nothing outside server mode, so demo use never uploads. */
export async function syncQueue({ retryRejected = false } = {}): Promise<number> {
  const target = uploadTargetOf(settings.get());
  if (!data.get().queue.some((q) => belongsTo(q, target))) return 0;
  const gen = generation;
  data.set({ syncing: true });
  try {
    const { sent, error } = await queue.flush({ retryRejected });
    if (gen === generation) data.set({ syncError: error });
    return sent;
  } catch (err) {
    if (gen === generation) data.set({ syncError: messageOf(err) });
    return 0;
  } finally {
    if (gen === generation) data.set({ syncing: false });
  }
}

/** True when a queued workout is waiting for `serverUrl` (the connected server). */
export const belongsTo = (q: QueuedWorkout, serverUrl: string | null): boolean =>
  serverUrl !== null && q.destinationServerUrl === serverUrl;

export const discardQueued = (clientId: string) => queue.remove(clientId);

/** Sends a workout saved for another server to the connected one. The caller confirms first. */
export async function moveQueuedTo(serverUrl: string, clientId: string): Promise<void> {
  if (uploadTargetOf(settings.get()) !== serverUrl) return; // changed while the dialog was open
  await queue.rebind(clientId, serverUrl);
  await refresh();
}

/**
 * Stores a finished workout. Resolves once it is safe on this phone; the upload continues in
 * the background. Without a server set up it waits in the queue.
 */
export async function submitWorkout(payload: WorkoutPayload): Promise<void> {
  if (currentMode() === "demo") {
    const workout = workoutFromPayload(payload);
    demo = { ...demo, workouts: [workout, ...demo.workouts.filter((w) => w.id !== workout.id)].slice(0, 40) };
    await writeJson(DEMO_KEY, demo);
    await refresh();
    return;
  }
  await queue.enqueue(payload);
  void refresh();
}

/** Routines to show; the starters stand in until the first sync. */
export function routinesOf(bootstrap: Bootstrap | null): Routine[] {
  return bootstrap?.routines ?? STARTER_ROUTINES;
}

const patchRoutines = (change: (routines: Routine[]) => Routine[]) => {
  const { bootstrap } = data.get();
  if (bootstrap) data.set({ bootstrap: { ...bootstrap, routines: change(bootstrap.routines) } });
};

export async function saveRoutine(
  input: Omit<Routine, "id" | "updatedAt"> & { id?: string },
): Promise<Routine> {
  let saved: Routine;
  if (currentMode() === "server") saved = await api.saveRoutine(input);
  else if (currentMode() === "demo") {
    saved = { ...input, id: input.id ?? createId("routine"), updatedAt: new Date().toISOString() };
  } else throw new ApiError("unexpected", "Connect to your server or turn on Demo Mode to save routines");

  patchRoutines((all) =>
    all.some((r) => r.id === saved.id) ? all.map((r) => (r.id === saved.id ? saved : r)) : [...all, saved],
  );
  await persistRoutines();
  return saved;
}

export async function deleteRoutine(id: string): Promise<void> {
  if (currentMode() === "server") await api.deleteRoutine(id);
  patchRoutines((all) => all.filter((r) => r.id !== id));
  await persistRoutines();
}

async function persistRoutines(): Promise<void> {
  if (currentMode() === "demo") {
    demo = { ...demo, routines: data.get().bootstrap?.routines ?? null };
    await writeJson(DEMO_KEY, demo);
  } else saveCache();
}
