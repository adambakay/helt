import { ApiError, confirmsWorkout } from "./api";
import type { WorkoutPayload } from "./types";

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface QueuedWorkout {
  payload: WorkoutPayload;
  /**
   * Normalized URL of the server this workout belongs to; it is never sent anywhere else.
   * Null when it was recorded before any server was connected.
   */
  destinationServerUrl: string | null;
  queuedAt: string;
  attempts: number;
  /** `rejected` entries failed server validation; they wait for the user, never auto-retry */
  status: "pending" | "rejected";
  lastError: string | null;
}

export interface FlushResult {
  sent: number;
  remaining: number;
  /** Why the flush stopped or what went wrong last, ready to show */
  error: string | null;
}

/**
 * Durable outbox for finished workouts. A workout is written to storage before any network
 * call and removed only after the server confirms it. `clientId` is the idempotency key, so a
 * retry after a lost response cannot create a duplicate. Every entry is bound to the server it
 * was recorded for.
 */
export class OfflineQueue {
  private items: QueuedWorkout[] = [];
  private loading: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private current: { promise: Promise<FlushResult>; abort: AbortController } | null = null;

  constructor(
    private readonly storage: KeyValueStorage,
    /** Uploads to the current server and resolves with the workout as the server stored it */
    private readonly send: (payload: WorkoutPayload, signal: AbortSignal) => Promise<unknown>,
    /** Normalized URL of the connected server, or null when there is none */
    private readonly getServerUrl: () => string | null,
    private readonly onChange: (items: QueuedWorkout[]) => void = () => {},
    private readonly key = "helt.queue.v1",
  ) {}

  load(): Promise<void> {
    this.loading ??= (async () => {
      const raw = await this.storage.getItem(this.key);
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.items = parsed
              .filter((i) => i?.payload?.clientId)
              .map((i) => ({ ...i, destinationServerUrl: i.destinationServerUrl ?? null }));
          }
        } catch {
          // Keep the unreadable blob for recovery instead of overwriting it with the next save
          await this.storage.setItem(`${this.key}.corrupt.${Date.now()}`, raw);
        }
      }
      this.onChange(this.items);
    })().catch((err) => {
      this.loading = null;
      throw err;
    });
    return this.loading;
  }

  list(): QueuedWorkout[] {
    return this.items;
  }

  private commit(next: QueuedWorkout[]): Promise<void> {
    this.items = next;
    this.onChange(next);
    const write = this.writing
      .catch(() => {})
      .then(() => this.storage.setItem(this.key, JSON.stringify(this.items)));
    this.writing = write;
    return write;
  }

  /** Resolves once the workout is on disk. The same clientId replaces its earlier entry. */
  async enqueue(payload: WorkoutPayload): Promise<void> {
    const destinationServerUrl = this.getServerUrl();
    await this.load();
    const entry: QueuedWorkout = {
      payload,
      destinationServerUrl,
      queuedAt: new Date().toISOString(),
      attempts: 0,
      status: "pending",
      lastError: null,
    };
    const exists = this.items.some((i) => i.payload.clientId === payload.clientId);
    await this.commit(
      exists
        ? this.items.map((i) => (i.payload.clientId === payload.clientId ? entry : i))
        : [...this.items, entry],
    );
  }

  async remove(clientId: string): Promise<void> {
    await this.load();
    await this.commit(this.items.filter((i) => i.payload.clientId !== clientId));
  }

  /** Binds workouts recorded before any server was connected to `serverUrl`. */
  async claimUnbound(serverUrl: string): Promise<void> {
    await this.load();
    if (!this.items.some((i) => i.destinationServerUrl === null)) return;
    await this.commit(
      this.items.map((i) => (i.destinationServerUrl === null ? { ...i, destinationServerUrl: serverUrl } : i)),
    );
  }

  /** Moves one workout to another server. Only for an explicit choice by the user. */
  async rebind(clientId: string, serverUrl: string): Promise<void> {
    await this.load();
    await this.commit(
      this.items.map((i) =>
        i.payload.clientId === clientId
          ? { ...i, destinationServerUrl: serverUrl, status: "pending", attempts: 0, lastError: null }
          : i,
      ),
    );
  }

  /** Stops the running flush. Call when the connection changes. Unconfirmed entries stay queued. */
  cancel(): void {
    this.current?.abort.abort();
    this.current = null;
  }

  /**
   * Sends the entries bound to the connected server. Concurrent calls share one run.
   * `retryRejected` also resends entries the server refused.
   */
  flush(options: { retryRejected?: boolean } = {}): Promise<FlushResult> {
    if (this.current) return this.current.promise;
    const abort = new AbortController();
    const promise = this.run(options, abort.signal).finally(() => {
      if (this.current?.abort === abort) this.current = null;
    });
    this.current = { promise, abort };
    return promise;
  }

  private async run(
    { retryRejected = false }: { retryRejected?: boolean },
    signal: AbortSignal,
  ): Promise<FlushResult> {
    const serverUrl = this.getServerUrl();
    await this.load();
    let sent = 0;
    let error: string | null = null;
    const tried = new Set<QueuedWorkout>();
    const isMine = (i: QueuedWorkout) => i.destinationServerUrl === serverUrl;

    // `getServerUrl` is compared again right before each send, with no await in between, so an
    // entry cannot leave for a server that was connected meanwhile.
    while (serverUrl !== null && !signal.aborted && this.getServerUrl() === serverUrl) {
      // Re-read each round so workouts queued during the flush go out too
      const entry = this.items.find(
        (i) => isMine(i) && !tried.has(i) && (i.status === "pending" || retryRejected),
      );
      if (!entry) break;
      tried.add(entry);
      try {
        const answer = await this.send(entry.payload, signal);
        // The local copy is deleted next, so a bare 2xx is not enough
        if (!confirmsWorkout(answer, entry.payload)) {
          throw new ApiError("unexpected", "The server did not confirm the workout");
        }
        sent += 1;
        // By reference: an entry replaced while sending is newer and still has to go out
        await this.commit(this.items.filter((i) => i !== entry));
      } catch (err) {
        // Cancelled, not failed: the entry waits unchanged for its own server
        if (signal.aborted) break;
        error = err instanceof Error ? err.message : "Sync failed";
        const kind = err instanceof ApiError ? err.kind : "server";
        const failed: QueuedWorkout = {
          ...entry,
          attempts: entry.attempts + 1,
          status: kind === "rejected" ? "rejected" : "pending",
          lastError: error,
        };
        tried.add(failed);
        await this.commit(this.items.map((i) => (i === entry ? failed : i)));
        // The next workout would fail the same way. A 5xx may be specific to one entry.
        if (kind !== "rejected" && kind !== "server") break;
      }
    }
    return { sent, remaining: this.items.filter(isMine).length, error };
  }
}
