import { describe, expect, it, vi } from "vitest";
import { type ApiError, createApi, normalizeServerUrl } from "../api";
import { GpsTracker } from "../gps";
import { ack, payload } from "./helpers";

/** Metres north of a fixed origin, as a location fix */
const fix = (meters: number, sec: number, accuracy = 5) => ({
  latitude: 50 + meters / 111_195,
  longitude: 14,
  accuracy,
  at: sec * 1000,
});

describe("GPS tracker", () => {
  it("measures distance, pace and interpolated 1 km splits", () => {
    const t = new GpsTracker(10);
    for (let s = 0; s <= 700; s++) t.addFix(fix(s * 3, s), s * 1000); // 3 m/s, 5:33 /km
    expect(t.distanceKm).toBeCloseTo(2.1, 1);
    expect(t.splits).toHaveLength(2);
    expect(t.splits[0].durationSec).toBeGreaterThanOrEqual(332);
    expect(t.splits[0].durationSec).toBeLessThanOrEqual(335);
    expect(t.currentPace(700_000)).toBeCloseTo(5.55, 1);
  });

  it("ignores jitter while standing, poor fixes and jumps", () => {
    const t = new GpsTracker(10);
    for (let s = 0; s < 60; s++) t.addFix(fix(s % 2 ? 2 : 0, s, 8), s * 1000);
    t.addFix(fix(500, 61, 120), 61_000);
    t.addFix(fix(900, 62), 62_000);
    expect(t.distanceKm).toBe(0);
  });

  it("does not count movement during a pause", () => {
    const t = new GpsTracker(10);
    t.addFix(fix(0, 0), 0);
    t.addFix(fix(30, 10), 10_000);
    t.breakContinuity();
    t.addFix(fix(1000, 400), 11_000);
    t.addFix(fix(1030, 410), 21_000);
    expect(t.distanceKm).toBeCloseTo(0.06, 2);
  });
});

describe("server URL", () => {
  it("normalizes what people type", () => {
    expect(normalizeServerUrl(" my.helt.dev/ ")).toBe("https://my.helt.dev");
    expect(normalizeServerUrl("HTTPS://My.Helt.dev")).toBe("https://my.helt.dev");
    expect(normalizeServerUrl("http://192.168.1.20:3000")).toBe("http://192.168.1.20:3000");
  });
  it("refuses plain http on public hosts and nonsense", () => {
    for (const bad of ["http://my.helt.dev", "http://10.evil.com", "ftp://x.dev", "https://user:pw@x.dev", "", "https://a b"]) {
      expect(() => normalizeServerUrl(bad), bad).toThrow();
    }
  });
});

describe("API client", () => {
  const respond = (status: number, body: string) =>
    vi.fn(async (_url: string, _init: RequestInit) => new Response(body, { status }));
  const client = (f: unknown, timeout?: number) =>
    createApi(() => ({ serverUrl: "https://h.dev", token: "secret" }), f as typeof fetch, timeout);
  const kindOf = (p: Promise<unknown>) => p.then(() => "ok", (e: ApiError) => e.kind);

  it("sends the bearer token and the local date", async () => {
    const f = respond(200, JSON.stringify({ date: "2026-12-30", todayScores: {}, routines: [] }));
    await client(f).bootstrap("2026-12-30");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://h.dev/api/mobile/bootstrap?date=2026-12-30");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer secret");
  });

  it("accepts a saved workout only as 200 or 201 with that workout in the body", async () => {
    const workout = await ack(payload("w1"));
    const save = (status: number, body: unknown) =>
      client(respond(status, JSON.stringify(body))).saveWorkout(payload("w1"));
    expect((await save(201, { workout })).id).toBe("mob_w1");
    expect((await save(200, { workout })).id).toBe("mob_w1");
    for (const [status, body] of [
      [202, { workout }],
      [200, {}],
      [200, { ok: true }],
      [201, { workout: null }],
      [201, { workout: { id: "mob_w1" } }],
      [201, { workout: { ...workout, id: "mob_other" } }],
    ] as const) {
      expect(await kindOf(save(status, body)), JSON.stringify(body)).toBe("unexpected");
    }
  });

  it("tells a cancelled request from a failed one", async () => {
    const hang = (_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    const abort = new AbortController();
    const saving = kindOf(client(hang).saveWorkout(payload("w1"), abort.signal));
    abort.abort();
    expect(await saving).toBe("cancelled");
  });

  it("sorts failures by what the app should do next", async () => {
    expect(await kindOf(client(respond(401, '{"error":"Unauthorized"}')).workouts())).toBe("unauthorized");
    expect(await kindOf(client(respond(400, '{"error":"title: too long"}')).workouts())).toBe("rejected");
    expect(await kindOf(client(respond(502, "<html>bad gateway")).workouts())).toBe("server");
    expect(await kindOf(client(respond(200, "<html>login")).workouts())).toBe("unexpected");
    expect(await kindOf(client(respond(200, "{}")).bootstrap("2026-12-30"))).toBe("unexpected");
    expect(await kindOf(client(async () => { throw new TypeError("offline"); }).workouts())).toBe("network");
    const hang = (_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    expect(await kindOf(client(hang, 10).workouts())).toBe("timeout");
  });
});
