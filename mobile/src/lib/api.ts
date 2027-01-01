import type { Bootstrap, Routine, Workout, WorkoutPayload } from "./types";

export const DEFAULT_SERVER_URL = "https://my.helt.dev";
const TIMEOUT_MS = 15_000;

export type ApiErrorKind = "network" | "timeout" | "unauthorized" | "rejected" | "server" | "unexpected" | "cancelled";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const isPrivateHost = (host: string) =>
  host === "localhost" ||
  host.endsWith(".local") ||
  /^(127|10)(\.\d{1,3}){3}$|^192\.168(\.\d{1,3}){2}$|^172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}$/.test(host);

/**
 * Normalizes what a person types into an origin. Plain http would expose the token, so it is
 * accepted for local network hosts only.
 */
export function normalizeServerUrl(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("Enter your Helt server URL");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  const m = withScheme.match(/^(https?):\/\/([a-z0-9.-]+)(:\d{1,5})?(\/[^?#]*)?$/i);
  if (!m) throw new Error("That does not look like a server URL");
  const scheme = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  if (scheme === "http" && !isPrivateHost(host)) throw new Error("Use https:// so your token stays private");
  return `${scheme}://${host}${m[3] ?? ""}${(m[4] ?? "").replace(/\/+$/, "")}`;
}

/** True when `answer` is the stored copy of `payload`, which makes the local copy disposable. */
export function confirmsWorkout(answer: unknown, payload: WorkoutPayload): answer is Workout {
  const w = answer as Partial<Workout> | null | undefined;
  return (
    typeof w === "object" &&
    w !== null &&
    w.id === `mob_${payload.clientId}` &&
    typeof w.startedAt === "string" &&
    Array.isArray(w.exercises)
  );
}

export interface ApiConfig {
  serverUrl: string;
  token: string | null;
}

export interface HeltApi {
  bootstrap(date: string): Promise<Bootstrap>;
  workouts(): Promise<Workout[]>;
  /** Resolves only when the server confirmed that it stored this workout. */
  saveWorkout(payload: WorkoutPayload, signal?: AbortSignal): Promise<Workout>;
  saveRoutine(routine: Omit<Routine, "id" | "updatedAt"> & { id?: string }): Promise<Routine>;
  deleteRoutine(id: string): Promise<boolean>;
}

export function createApi(
  getConfig: () => ApiConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  timeoutMs = TIMEOUT_MS,
): HeltApi {
  async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return (await send<T>(method, path, body, signal)).json;
  }

  async function send<T>(
    method: string,
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; json: T }> {
    const { serverUrl, token } = getConfig();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let res: Response;
    let text: string;
    try {
      res = await fetchImpl(`${serverUrl}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      text = await res.text();
    } catch {
      if (signal?.aborted) throw new ApiError("cancelled", "Sync was cancelled");
      throw timedOut
        ? new ApiError("timeout", "The server took too long to answer")
        : new ApiError("network", "Could not reach the server");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }

    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // Handled below: a proxy error page or a URL that is not a Helt server
    }

    if (!res.ok) {
      const detail = (json as { error?: unknown } | null)?.error;
      const message = typeof detail === "string" ? detail : `Server answered ${res.status}`;
      if (res.status === 401 || res.status === 403) {
        throw new ApiError("unauthorized", "The server did not accept this API token", res.status);
      }
      if (res.status === 400 || res.status === 413 || res.status === 422) {
        throw new ApiError("rejected", message, res.status);
      }
      if (res.status === 404 && json === null) {
        throw new ApiError("unexpected", "No Helt mobile API at this URL", 404);
      }
      throw new ApiError("server", message, res.status);
    }
    if (json === null || typeof json !== "object") {
      throw new ApiError("unexpected", "This URL did not answer like a Helt server", res.status);
    }
    return { status: res.status, json: json as T };
  }

  return {
    async bootstrap(date) {
      const data = await request<Bootstrap>("GET", `/api/mobile/bootstrap?date=${encodeURIComponent(date)}`);
      if (typeof data.date !== "string" || !data.todayScores || !Array.isArray(data.routines)) {
        throw new ApiError("unexpected", "This URL did not answer like a Helt server");
      }
      return data;
    },
    async workouts() {
      const { workouts } = await request<{ workouts: Workout[] }>("GET", "/api/workouts?range=all");
      if (!Array.isArray(workouts)) throw new ApiError("unexpected", "Unexpected workout list");
      return workouts;
    },
    async saveWorkout(payload, signal) {
      const { status, json } = await send<{ workout?: unknown }>("POST", "/api/workouts", payload, signal);
      if ((status !== 200 && status !== 201) || !confirmsWorkout(json.workout, payload)) {
        throw new ApiError("unexpected", "The server did not confirm the workout", status);
      }
      return json.workout;
    },
    async saveRoutine({ id, name, notes, exercises }) {
      const body = { ...(id ? { id } : {}), name, ...(notes ? { notes } : {}), exercises };
      return (await request<{ routine: Routine }>("POST", "/api/routines", body)).routine;
    },
    async deleteRoutine(id) {
      return (await request<{ deleted: boolean }>("DELETE", `/api/routines?id=${encodeURIComponent(id)}`)).deleted;
    },
  };
}
