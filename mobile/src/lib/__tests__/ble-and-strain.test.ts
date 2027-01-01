import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import {
  type BleAdapter,
  BleHrClient,
  decodeBase64,
  HR_SERVICE,
  type HeartRateMeasurement,
  parseHeartRateMeasurement as parse,
} from "../ble-hr";
import { classifyHrZone, computeStrain, edwardsTrimp } from "../catalog";
import { estimate1RM } from "../exercises";
import { GpsTracker } from "../gps";
import { OfflineQueue } from "../offline-queue";
import { HrRecorder } from "../session-hr";
import type { WorkoutPayload } from "../types";
import { buildWorkoutPayload } from "../workout-payload";
import { ack, base64, MemoryStorage, payload } from "./helpers";

const bytes = (...b: number[]) => Uint8Array.from(b);

describe("0x2A37 heart rate measurement parser", () => {
  it("reads 8-bit heart rate", () => {
    expect(parse(bytes(0x00, 72))).toEqual({ bpm: 72, contact: "unsupported", energyKj: null, rrMs: [] });
  });

  it("reads 16-bit heart rate as little-endian", () => {
    expect(parse(bytes(0x01, 0xb4, 0x00))?.bpm).toBe(180);
    expect(parse(bytes(0x01, 0x04, 0x01))?.bpm).toBe(260);
  });

  it("decodes sensor contact from bits 1 and 2", () => {
    expect(parse(bytes(0x00, 70))?.contact).toBe("unsupported");
    // Bit 1 alone means nothing while the feature is unsupported
    expect(parse(bytes(0x02, 70))?.contact).toBe("unsupported");
    expect(parse(bytes(0x04, 70))?.contact).toBe("lost");
    expect(parse(bytes(0x06, 70))?.contact).toBe("detected");
  });

  it("reads energy expended", () => {
    expect(parse(bytes(0x08, 70, 0x2c, 0x01))).toMatchObject({ bpm: 70, energyKj: 300, rrMs: [] });
  });

  it("converts RR intervals from 1/1024 s to milliseconds", () => {
    const m = parse(bytes(0x10, 60, 0x00, 0x04, 0x00, 0x02));
    expect(m?.rrMs).toEqual([1000, 500]);
  });

  it("walks the offsets when every field is present", () => {
    // 16-bit HR, contact detected, energy, two RR intervals
    const m = parse(bytes(0x1f, 0x96, 0x00, 0x0a, 0x00, 0x9a, 0x01, 0x00, 0x02));
    expect(m).toEqual({ bpm: 150, contact: "detected", energyKj: 10, rrMs: [(410 * 1000) / 1024, 500] });
  });

  it("returns null without a complete heart rate", () => {
    expect(parse(bytes())).toBeNull();
    expect(parse(bytes(0x00))).toBeNull();
    expect(parse(bytes(0x01, 0x50))).toBeNull();
  });

  it("keeps the heart rate when optional fields are cut off", () => {
    expect(parse(bytes(0x18, 88, 0x01))).toEqual({ bpm: 88, contact: "unsupported", energyKj: null, rrMs: [] });
    expect(parse(bytes(0x10, 88, 0x00, 0x04, 0x33))?.rrMs).toEqual([1000]);
  });

  it("decodes base64 and rejects malformed input", () => {
    for (const sample of [[1], [0, 72], [255, 0, 128], [1, 2, 3, 4]]) {
      expect([...decodeBase64(base64(...sample))!]).toEqual(sample);
    }
    expect(decodeBase64("A")).toBeNull();
    expect(decodeBase64("!!!!")).toBeNull();
  });

  it("accepts base64 padding only where it completes the last group", () => {
    expect([...decodeBase64("AEg=")!]).toEqual([0, 72]);
    expect([...decodeBase64("AQ==")!]).toEqual([1]);
    for (const bad of ["AEg", "AEg==", "AEg=====", "AQ=", "AQ", "A===", "====", "=", "AE=g", "AEg=AEg=", "AEg=\n"]) {
      expect(decodeBase64(bad), bad).toBeNull();
    }
  });
});

describe("BLE client", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup(options: { services?: string[]; connect?: () => Promise<void> } = {}) {
    let notify: (e: { message: string } | null, c: { value: string } | null) => void = () => {};
    let drop = () => {};
    let setPower: (s: string) => void = () => {};
    const connect = vi.fn(options.connect ?? (async () => {}));
    const sub = { remove: () => {} };
    const adapter: BleAdapter = {
      onStateChange: (l) => {
        setPower = l;
        l("PoweredOn");
        return sub;
      },
      startDeviceScan: (_u, _o, l) => l(null, { id: "a", name: "Polar H10" }),
      stopDeviceScan: () => {},
      connectedDevices: async () => [{ id: "b", name: "Fitbit Air" }],
      isDeviceConnected: async () => false,
      connectToDevice: async (id) => {
        await connect();
        return { id, name: null };
      },
      cancelDeviceConnection: async () => {},
      discoverAllServicesAndCharacteristicsForDevice: async () => {},
      servicesForDevice: async () => (options.services ?? [HR_SERVICE]).map((uuid) => ({ uuid })),
      onDeviceDisconnected: (_id, l) => {
        drop = () => l(null, null);
        return sub;
      },
      monitorCharacteristicForDevice: (_id, _s, _c, l) => {
        notify = l as typeof notify;
        return sub;
      },
      readCharacteristicForDevice: async () => ({ value: base64(83) }),
    };
    const seen: HeartRateMeasurement[] = [];
    const client = new BleHrClient({
      loadAdapter: () => adapter,
      requestPermission: async () => true,
      onState: () => {},
      onMeasurement: (m) => seen.push(m),
    });
    return {
      client,
      connect,
      seen,
      send: (v: string) => notify(null, { value: v }),
      drop: () => drop(),
      setPower: (s: string) => setPower(s),
    };
  }
  const sensor = { id: "a", name: "Polar H10", rssi: null };

  it("reports itself unavailable without the native module", async () => {
    const client = new BleHrClient({
      loadAdapter: () => {
        throw new Error("no native module");
      },
      requestPermission: async () => true,
      onState: () => {},
      onMeasurement: () => {},
    });
    await client.scan();
    expect(client.state.status).toBe("unavailable");
    await client.connect(sensor);
    expect(client.state).toMatchObject({ status: "unavailable", device: null });
  });

  it("lists advertising sensors and ones already paired with the phone", async () => {
    const { client } = setup();
    await client.scan();
    expect(client.state.found.map((f) => f.name)).toEqual(["Fitbit Air", "Polar H10"]);
    vi.advanceTimersByTime(15_000);
    expect(client.state.status).toBe("idle");
  });

  it("streams measurements, battery and contact state", async () => {
    const { client, seen, send } = setup();
    await client.connect(sensor);
    await vi.advanceTimersByTimeAsync(0);
    expect(client.state).toMatchObject({ status: "connected", battery: 83 });
    send(base64(0x06, 131));
    send(base64(0x04, 131));
    send("?");
    expect(seen.map((m) => m.bpm)).toEqual([131, 131]);
    expect(client.state.contactLost).toBe(true);
  });

  it("reconnects after a drop, and stops once the user disconnects", async () => {
    const { client, connect, drop, seen, send } = setup();
    await client.connect(sensor);
    drop();
    drop(); // native layers report one drop more than once
    expect(client.state.status).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(client.state.status).toBe("connected");
    expect(connect).toHaveBeenCalledTimes(2);
    send(base64(0, 99));
    expect(seen).toHaveLength(1);

    drop();
    await client.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(client.state).toMatchObject({ status: "idle", device: null });
  });

  it("reconnects when Bluetooth is switched back on", async () => {
    const { client, setPower } = setup();
    await client.connect(sensor);
    setPower("PoweredOff");
    expect(client.state.status).toBe("reconnecting");
    setPower("PoweredOn");
    await vi.advanceTimersByTimeAsync(0);
    expect(client.state.status).toBe("connected");
  });

  it("refuses a device without the heart rate service", async () => {
    const { client } = setup({ services: ["0000180f-0000-1000-8000-00805f9b34fb"] });
    await client.connect(sensor);
    expect(client.state).toMatchObject({ status: "idle", device: null });
    expect(client.state.error).toContain("does not share heart rate");
  });

  it("ignores a connection that completes after the user cancelled it", async () => {
    let finish = () => {};
    const { client } = setup({ connect: () => new Promise<void>((r) => (finish = r)) });
    const connecting = client.connect(sensor);
    await vi.advanceTimersByTimeAsync(0);
    await client.disconnect();
    finish();
    await connecting;
    expect(client.state.status).toBe("idle");
  });
});

describe("Epley e1RM", () => {
  it("matches the web formula", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(80, 8)).toBe(101.3);
    expect(estimate1RM(60, 10)).toBe(80);
  });
  it("is 0 without load or reps", () => {
    expect(estimate1RM(0, 10)).toBe(0);
    expect(estimate1RM(80, 0)).toBe(0);
    expect(estimate1RM(Number.NaN, 5)).toBe(0);
  });
});

describe("zones and strain", () => {
  const zones = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };

  it("places bpm in the five zones at their edges", () => {
    expect([135, 136, 154, 155, 169, 170, 183, 184].map(classifyHrZone)).toEqual([
      "z1", "z2", "z2", "z3", "z3", "z4", "z4", "z5",
    ]);
  });

  it("computes Edwards TRIMP and the 0-21 curve", () => {
    const z = { z1: 5, z2: 20, z3: 10, z4: 5, z5: 0 };
    expect(edwardsTrimp(z)).toBe(95);
    expect(computeStrain({ activityType: "running", durationMin: 40, zones: z })).toBe(9.4);
    expect(computeStrain({ activityType: "walking", durationMin: 40, zones: z })).toBe(2.9);
    expect(computeStrain({ activityType: "running", durationMin: 600, zones: { ...zones, z5: 600 } })).toBe(21);
  });

  it("falls back to duration without heart rate, and adds 1.4 load per working set", () => {
    expect(computeStrain({ activityType: "running", durationMin: 40, zones: null })).toBe(7.6);
    expect(computeStrain({ activityType: "weightlifting", durationMin: 60, zones: null, workingSets: 16 })).toBe(8.9);
    expect(computeStrain({ activityType: "running", durationMin: 0, zones: null })).toBe(0);
  });

  it("never adds strain for recovery modalities", () => {
    for (const activityType of ["sauna", "cold_plunge", "breathwork", "massage"]) {
      expect(computeStrain({ activityType, durationMin: 60, zones: { ...zones, z5: 60 } })).toBe(0);
    }
  });
});

describe("heart rate recorder", () => {
  const feed = (r: HrRecorder, bpm: number, fromSec: number, toSec: number, source: "sensor" | "simulator" = "sensor") => {
    for (let s = fromSec; s <= toSec; s++) r.add({ bpm, at: s * 1000, source }, s * 1000);
  };

  it("credits zone time between samples and averages into 5 s points", () => {
    const r = new HrRecorder();
    feed(r, 120, 0, 60);
    feed(r, 160, 61, 120);
    expect(r.zoneMinutes.z1).toBeCloseTo(61 / 60, 5);
    expect(r.zoneMinutes.z3).toBeCloseTo(59 / 60, 5);
    expect(r.max).toBe(160);
    expect(r.stream()).toHaveLength(25);
    expect(r.stream()[0]).toEqual({ min: 0.04, bpm: 120 });
  });

  it("credits nothing across signal loss or a pause", () => {
    const r = new HrRecorder();
    feed(r, 120, 0, 10);
    feed(r, 120, 300, 310);
    expect(r.zoneMinutes.z1).toBeCloseTo(20 / 60, 5);
    r.breakContinuity();
    r.add({ bpm: 120, at: 315_000, source: "sensor" }, 311_000);
    expect(r.zoneMinutes.z1).toBeCloseTo(20 / 60, 5);
  });

  it("scales partial coverage to the session, and gives up below 10%", () => {
    const r = new HrRecorder();
    feed(r, 160, 0, 600);
    expect(r.zonesFor(20)).toMatchObject({ z3: 20 });
    expect(r.zonesFor(200)).toBeNull();
  });

  it("drops impossible readings", () => {
    const r = new HrRecorder();
    expect(r.add({ bpm: 0, at: 0, source: "sensor" }, 0)).toBe(false);
    expect(r.add({ bpm: 255, at: 0, source: "sensor" }, 0)).toBe(false);
    expect(r.avg).toBeNull();
  });

  it("never mixes simulated and real readings", () => {
    const r = new HrRecorder();
    feed(r, 190, 0, 30, "simulator");
    feed(r, 120, 31, 40);
    expect(r).toMatchObject({ source: "sensor", avg: 120, max: 120 });
    feed(r, 190, 41, 50, "simulator");
    expect(r.max).toBe(120);
  });

  it("continues from a saved snapshot", () => {
    const r = new HrRecorder();
    feed(r, 140, 0, 30);
    const restored = new HrRecorder(JSON.parse(JSON.stringify(r.snapshot())));
    feed(restored, 140, 31, 60);
    expect(restored.avg).toBe(140);
    expect(restored.stream().length).toBe(13);
  });
});

describe("offline queue", () => {
  const A = "https://a.dev";
  const B = "https://b.dev";
  const at = (url: string | null) => () => url;
  const offline = () => Promise.reject(new ApiError("network", "Could not reach the server"));

  it("keeps a workout through an app restart and sends it once", async () => {
    const storage = new MemoryStorage();
    const first = new OfflineQueue(storage, offline, at(A));
    await first.enqueue(payload("w1"));
    expect(await first.flush()).toMatchObject({ sent: 0, remaining: 1 });

    const send = vi.fn(ack);
    const second = new OfflineQueue(storage, send, at(A));
    expect(await second.flush()).toEqual({ sent: 1, remaining: 0, error: null });
    await second.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await new OfflineQueue(storage, send, at(A)).flush()).toMatchObject({ sent: 0 });
  });

  it("retries a lost response with the same clientId", async () => {
    const server = new Map<string, unknown>();
    let loseResponse = true;
    const queue = new OfflineQueue(new MemoryStorage(), async (p) => {
      server.set(p.clientId, p);
      if (loseResponse) throw new ApiError("timeout", "The server took too long to answer");
      return ack(p);
    }, at(A));
    await queue.enqueue(payload("w1"));
    await queue.flush();
    loseResponse = false;
    await queue.flush();
    expect(server.size).toBe(1);
    expect(queue.list()).toHaveLength(0);
  });

  it("replaces an entry queued twice under one clientId", async () => {
    const queue = new OfflineQueue(new MemoryStorage(), offline, at(A));
    await queue.enqueue(payload("w1", "Old"));
    await queue.enqueue(payload("w1", "New"));
    expect(queue.list().map((i) => i.payload.title)).toEqual(["New"]);
  });

  it("shares one run between concurrent flushes", async () => {
    const send = vi.fn(ack);
    const queue = new OfflineQueue(new MemoryStorage(), send, at(A));
    await queue.enqueue(payload("w1"));
    await Promise.all([queue.flush(), queue.flush(), queue.flush()]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends workouts queued or replaced while a flush is running", async () => {
    const sent: string[] = [];
    const queue: OfflineQueue = new OfflineQueue(new MemoryStorage(), async (p) => {
      sent.push(p.title);
      if (sent.length === 1) {
        await queue.enqueue(payload("w1", "Edited"));
        await queue.enqueue(payload("w2", "Second"));
      }
      return ack(p);
    }, at(A));
    await queue.enqueue(payload("w1", "First"));
    await queue.flush();
    expect(sent).toEqual(["First", "Edited", "Second"]);
    expect(queue.list()).toHaveLength(0);
  });

  it("parks a refused workout without blocking the others", async () => {
    let fixed = false;
    const send = vi.fn(async (p: WorkoutPayload) => {
      if (p.clientId === "bad" && !fixed) throw new ApiError("rejected", "date: is in the future", 400);
      return ack(p);
    });
    const queue = new OfflineQueue(new MemoryStorage(), send, at(A));
    await queue.enqueue(payload("bad"));
    await queue.enqueue(payload("good"));
    expect(await queue.flush()).toMatchObject({ sent: 1, remaining: 1 });
    expect(queue.list()[0]).toMatchObject({ status: "rejected", lastError: "date: is in the future" });

    await queue.flush();
    expect(send).toHaveBeenCalledTimes(2);
    fixed = true;
    expect(await queue.flush({ retryRejected: true })).toMatchObject({ sent: 1, remaining: 0 });
  });

  it("stops at the first network failure but passes a server error on one entry", async () => {
    const offlineSend = vi.fn(offline);
    const a = new OfflineQueue(new MemoryStorage(), offlineSend, at(A));
    await a.enqueue(payload("w1"));
    await a.enqueue(payload("w2"));
    await a.flush();
    expect(offlineSend).toHaveBeenCalledTimes(1);

    const b = new OfflineQueue(new MemoryStorage(), async (p) => {
      if (p.clientId === "w1") throw new ApiError("server", "Saving workout failed", 500);
      return ack(p);
    }, at(A));
    await b.enqueue(payload("w1"));
    await b.enqueue(payload("w2"));
    expect(await b.flush()).toMatchObject({ sent: 1, remaining: 1 });
    expect(b.list()[0].status).toBe("pending");
  });

  it("sets unreadable storage aside instead of overwriting it", async () => {
    const storage = new MemoryStorage();
    storage.map.set("helt.queue.v1", "{broken");
    const queue = new OfflineQueue(storage, offline, at(A));
    await queue.enqueue(payload("w1"));
    expect([...storage.map.entries()].some(([k, v]) => k.includes("corrupt") && v === "{broken")).toBe(true);
    expect(queue.list()).toHaveLength(1);
  });

  it("fails loudly when the workout cannot be written", async () => {
    const storage = new MemoryStorage();
    storage.setItem = async () => {
      throw new Error("disk full");
    };
    await expect(new OfflineQueue(storage, offline, at(A)).enqueue(payload("w1"))).rejects.toThrow("disk full");
  });

  it("sends a workout only to the server it was recorded for", async () => {
    const storage = new MemoryStorage();
    let url: string | null = A;
    const sent: string[] = [];
    const open = () =>
      new OfflineQueue(storage, async (p) => {
        sent.push(`${p.clientId}>${url}`);
        return ack(p);
      }, () => url);
    const queue = open();
    await queue.enqueue(payload("for-a"));
    url = B;
    await queue.enqueue(payload("for-b"));
    expect(queue.list().map((i) => i.destinationServerUrl)).toEqual([A, B]);

    // The binding survives a restart, and other servers' workouts are not counted as pending
    const restarted = open();
    expect(await restarted.flush({ retryRejected: true })).toEqual({ sent: 1, remaining: 0, error: null });
    expect(sent).toEqual([`for-b>${B}`]);
    expect(restarted.list().map((i) => i.payload.clientId)).toEqual(["for-a"]);

    url = null;
    expect(await restarted.flush()).toMatchObject({ sent: 0 });
    url = A;
    await restarted.flush();
    expect(sent).toEqual([`for-b>${B}`, `for-a>${A}`]);
  });

  it("holds workouts recorded without a server until they are claimed, also from older versions", async () => {
    const storage = new MemoryStorage();
    storage.map.set(
      "helt.queue.v1",
      JSON.stringify([{ payload: payload("old"), queuedAt: "x", attempts: 0, status: "pending", lastError: null }]),
    );
    const send = vi.fn(ack);
    let url: string | null = null;
    const queue = new OfflineQueue(storage, send, () => url);
    await queue.enqueue(payload("new"));
    url = A;
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
    await queue.claimUnbound(A);
    await queue.claimUnbound(B); // already bound, so this changes nothing
    expect(queue.list().map((i) => i.destinationServerUrl)).toEqual([A, A]);
    expect(await queue.flush()).toMatchObject({ sent: 2, remaining: 0 });
  });

  it("moves a workout to another server only on request", async () => {
    let url = A;
    const queue = new OfflineQueue(new MemoryStorage(), ack, () => url);
    await queue.enqueue(payload("w1"));
    url = B;
    expect(await queue.flush()).toMatchObject({ sent: 0 });
    await queue.rebind("w1", B);
    expect(await queue.flush()).toMatchObject({ sent: 1 });
  });

  it("stops a running flush when the connection changes", async () => {
    let url = A;
    const sent: string[] = [];
    const queue = new OfflineQueue(new MemoryStorage(), (p, signal) => {
      sent.push(`${p.clientId}>${url}`);
      if (url === B) return ack(p);
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    }, () => url);
    await queue.enqueue(payload("w1"));
    await queue.enqueue(payload("w2"));
    const old = queue.flush();
    await vi.waitFor(() => expect(sent).toHaveLength(1));

    url = B;
    queue.cancel();
    await queue.enqueue(payload("w3"));
    // The new run does not wait for, or share, the old one
    expect(await queue.flush()).toMatchObject({ sent: 1 });
    expect(await old).toMatchObject({ sent: 0, error: null });
    expect(sent).toEqual([`w1>${A}`, `w3>${B}`]);
    expect(queue.list()).toMatchObject([
      { payload: { clientId: "w1" }, attempts: 0, status: "pending", lastError: null },
      { payload: { clientId: "w2" }, attempts: 0, status: "pending" },
    ]);
  });

  it("does not continue on a new server even without a cancel", async () => {
    let url = A;
    const sent: string[] = [];
    const queue = new OfflineQueue(new MemoryStorage(), async (p) => {
      sent.push(p.clientId);
      url = B;
      return ack(p);
    }, () => url);
    await queue.enqueue(payload("w1"));
    await queue.enqueue(payload("w2"));
    await queue.flush();
    expect(sent).toEqual(["w1"]);
  });

  it("keeps a workout until the server returns that same workout", async () => {
    const stored = await ack(payload("w1"));
    for (const answer of [undefined, null, {}, { id: "mob_w1" }, { ...stored, id: "mob_w2" }, { ...stored, id: "w1" }]) {
      const queue = new OfflineQueue(new MemoryStorage(), async () => answer, at(A));
      await queue.enqueue(payload("w1"));
      expect(await queue.flush(), JSON.stringify(answer)).toMatchObject({ sent: 0, remaining: 1 });
      expect(queue.list()[0]).toMatchObject({ status: "pending", lastError: "The server did not confirm the workout" });
    }
  });
});

describe("simulated heart rate and GPS splits", () => {
  const run = (source: "sensor" | "simulator") => {
    const gps = new GpsTracker(10);
    for (let s = 0; s <= 400; s++) {
      gps.addHr({ bpm: 150, source });
      gps.addFix({ latitude: 50 + (s * 3) / 111_195, longitude: 14, accuracy: 5, at: s * 1000 }, s * 1000);
    }
    return gps.splits;
  };

  it("averages sensor readings only", () => {
    expect(run("sensor")[0].avgHrBpm).toBe(150);
    expect(run("simulator")[0]).toMatchObject({ index: 1, avgHrBpm: null });
  });

  it("strips split heart rate when heart rate is left out of the upload", () => {
    const build = (includeHr: boolean) =>
      buildWorkoutPayload({
        clientId: "r1",
        activityType: "running",
        title: "Run",
        startedAt: 0,
        endedAt: 1_800_000,
        activeMs: 1_800_000,
        hr: new HrRecorder(),
        includeHr,
        splits: run("sensor"),
      }).splits;
    expect(build(true)?.[0].avgHrBpm).toBe(150);
    expect(build(false)).toMatchObject([{ index: 1, avgHrBpm: null }]);
    expect(build(false)![0].durationSec).toBe(build(true)![0].durationSec);
  });
});
