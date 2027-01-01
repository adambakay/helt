/**
 * Bluetooth LE heart-rate client for any sensor that implements the Bluetooth SIG Heart Rate
 * Service. The native BLE module is injected, so this file runs (and is tested) without it.
 */
export const HR_SERVICE = "0000180d-0000-1000-8000-00805f9b34fb";
export const HR_MEASUREMENT = "00002a37-0000-1000-8000-00805f9b34fb";
export const BATTERY_SERVICE = "0000180f-0000-1000-8000-00805f9b34fb";
export const BATTERY_LEVEL = "00002a19-0000-1000-8000-00805f9b34fb";

// ── 0x2A37 Heart Rate Measurement parser ─────────────────────────────────────

export interface HeartRateMeasurement {
  bpm: number;
  /** `unsupported` when the sensor does not report skin contact */
  contact: "unsupported" | "detected" | "lost";
  /** Kilojoules since the last reset, when present */
  energyKj: number | null;
  /** Beat-to-beat intervals in milliseconds, oldest first */
  rrMs: number[];
}

/**
 * Layout (little-endian): flags u8, heart rate u8 or u16, [energy u16], [RR u16 × n].
 * Flags: bit 0 = 16-bit heart rate, bit 1 = contact detected, bit 2 = contact supported,
 * bit 3 = energy present, bit 4 = RR intervals present (unit 1/1024 s).
 *
 * Returns null when the heart rate itself is missing. If a packet is cut off later, the heart
 * rate is still valid and only the incomplete optional fields are dropped.
 */
export function parseHeartRateMeasurement(bytes: Uint8Array): HeartRateMeasurement | null {
  if (bytes.length < 2) return null;
  const flags = bytes[0];
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);

  let offset = 1;
  let bpm: number;
  if (flags & 0x01) {
    if (bytes.length < 3) return null;
    bpm = u16(offset);
    offset += 2;
  } else {
    bpm = bytes[offset];
    offset += 1;
  }

  const contact = !(flags & 0x04) ? "unsupported" : flags & 0x02 ? "detected" : "lost";

  let energyKj: number | null = null;
  let truncated = false;
  if (flags & 0x08) {
    if (offset + 2 <= bytes.length) energyKj = u16(offset);
    else truncated = true;
    offset += 2;
  }

  const rrMs: number[] = [];
  if (flags & 0x10 && !truncated) {
    for (; offset + 2 <= bytes.length; offset += 2) rrMs.push((u16(offset) * 1000) / 1024);
  }
  return { bpm, contact, energyKj, rrMs };
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Characteristic values cross the native bridge as base64. Null for malformed input. */
export function decodeBase64(value: string): Uint8Array | null {
  // Whole groups of four, with "=" only as the one or two characters that complete the last
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return null;
  const clean = value.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let at = 0;
  for (const ch of clean) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    buffer = ((buffer << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (buffer >> bits) & 0xff;
    }
  }
  return out;
}

// ── Native surface (the subset of react-native-ble-plx that is used) ─────────

export interface Subscription {
  remove(): void;
}

export interface BleDevice {
  id: string;
  name: string | null;
  localName?: string | null;
  rssi?: number | null;
}

type Listener<T> = (error: { message: string } | null, value: T | null) => void;

export interface BleAdapter {
  onStateChange(listener: (state: string) => void, emitCurrent?: boolean): Subscription;
  startDeviceScan(uuids: string[] | null, options: null, listener: Listener<BleDevice>): unknown;
  stopDeviceScan(): unknown;
  connectedDevices(serviceUuids: string[]): Promise<BleDevice[]>;
  isDeviceConnected(id: string): Promise<boolean>;
  connectToDevice(id: string, options?: { timeout?: number; autoConnect?: boolean }): Promise<BleDevice>;
  cancelDeviceConnection(id: string): Promise<unknown>;
  discoverAllServicesAndCharacteristicsForDevice(id: string): Promise<unknown>;
  servicesForDevice(id: string): Promise<{ uuid: string }[]>;
  onDeviceDisconnected(id: string, listener: Listener<BleDevice>): Subscription;
  monitorCharacteristicForDevice(
    id: string,
    service: string,
    characteristic: string,
    listener: Listener<{ value: string | null }>,
  ): Subscription;
  readCharacteristicForDevice(
    id: string,
    service: string,
    characteristic: string,
  ): Promise<{ value: string | null }>;
}

// ── Client ───────────────────────────────────────────────────────────────────

export type BleStatus =
  /** No native module: Expo Go, simulator or web */
  | "unavailable"
  | "idle"
  | "scanning"
  | "connecting"
  | "connected"
  /** Connection dropped; retrying until the user disconnects */
  | "reconnecting";

export interface FoundSensor {
  id: string;
  name: string;
  rssi: number | null;
}

export interface BleHrState {
  status: BleStatus;
  found: FoundSensor[];
  device: FoundSensor | null;
  battery: number | null;
  /** Skin contact lost, as reported by the sensor */
  contactLost: boolean;
  error: string | null;
}

export interface BleHrDeps {
  /** Returns null when the native module is missing. Called at most once. */
  loadAdapter: () => BleAdapter | null;
  requestPermission: () => Promise<boolean>;
  onState: (state: BleHrState) => void;
  onMeasurement: (m: HeartRateMeasurement) => void;
}

const SCAN_MS = 15_000;
const CONNECT_TIMEOUT_MS = 12_000;
const POWER_WAIT_MS = 4_000;
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

class NotAnHrSensor extends Error {}

const sensorOf = (d: BleDevice): FoundSensor => ({
  id: d.id,
  name: d.localName || d.name || "Heart rate sensor",
  rssi: d.rssi ?? null,
});

export class BleHrClient {
  state: BleHrState = {
    status: "idle",
    found: [],
    device: null,
    battery: null,
    contactLost: false,
    error: null,
  };

  private adapter: BleAdapter | null | undefined;
  private power = "Unknown";
  private subs: Subscription[] = [];
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  /** Bumped by every user action, so results of superseded async work are dropped */
  private epoch = 0;
  /** Identifies the newest connection attempt, so an overtaken one cannot report a drop */
  private run = 0;

  constructor(private readonly deps: BleHrDeps) {}

  private patch(next: Partial<BleHrState>): void {
    this.state = { ...this.state, ...next };
    this.deps.onState(this.state);
  }

  private load(): BleAdapter | null {
    if (this.adapter !== undefined) return this.adapter;
    try {
      this.adapter = this.deps.loadAdapter();
    } catch {
      this.adapter = null;
    }
    this.adapter?.onStateChange((power) => {
      const was = this.power;
      this.power = power;
      const wanted = this.state.device;
      if (!wanted) return;
      if (power === "PoweredOn" && was !== "PoweredOn" && this.state.status === "reconnecting") {
        this.attempt = 0;
        void this.open(wanted, this.epoch);
      } else if (power === "PoweredOff" && this.state.status !== "connecting") {
        this.dropped(wanted, this.epoch);
      }
    }, true);
    if (!this.adapter) this.patch({ status: "unavailable" });
    return this.adapter;
  }

  /** Permission and radio checks shared by scan and connect. */
  private async ready(): Promise<BleAdapter | null> {
    const adapter = this.load();
    if (!adapter) return null;
    if (!(await this.deps.requestPermission())) {
      this.patch({ error: "Bluetooth permission is off. Allow it in the system settings." });
      return null;
    }
    const deadline = Date.now() + POWER_WAIT_MS;
    // The radio reports Unknown or Resetting for a moment after launch
    while (/Unknown|Resetting/.test(this.power) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (this.power === "PoweredOn") return adapter;
    this.patch({
      error:
        this.power === "Unauthorized"
          ? "Bluetooth permission is off. Allow it in the system settings."
          : this.power === "Unsupported"
            ? "This device has no Bluetooth LE. Use the HR simulator instead."
            : "Turn on Bluetooth to find your sensor.",
    });
    return null;
  }

  async scan(): Promise<void> {
    if (this.state.status === "scanning") return;
    const epoch = this.epoch;
    const resting = this.state.status;
    if (resting !== "idle") return;
    this.patch({ error: null, found: [] });
    const adapter = await this.ready();
    if (!adapter || epoch !== this.epoch || this.state.status !== "idle") return;

    this.patch({ status: "scanning" });
    const add = (d: BleDevice | null) => {
      if (!d || this.state.status !== "scanning") return;
      const sensor = sensorOf(d);
      const rest = this.state.found.filter((f) => f.id !== sensor.id);
      this.patch({ found: [...rest, sensor].sort((a, b) => a.name.localeCompare(b.name)) });
    };
    this.scanTimer = setTimeout(() => this.stopScan(), SCAN_MS);
    adapter.startDeviceScan([HR_SERVICE], null, (error, device) => {
      if (error) {
        this.stopScan();
        this.patch({ error: error.message });
      } else add(device);
    });
    // A wearable already paired with this phone stops advertising, so ask the system for it too
    try {
      for (const d of await adapter.connectedDevices([HR_SERVICE])) add(d);
    } catch {
      // The scan result alone is enough
    }
  }

  stopScan(): void {
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = null;
    if (this.state.status !== "scanning") return;
    void this.adapter?.stopDeviceScan();
    this.patch({ status: "idle" });
  }

  async connect(sensor: FoundSensor): Promise<void> {
    this.stopScan();
    await this.teardown();
    const epoch = ++this.epoch;
    this.attempt = 0;
    this.patch({ status: "connecting", device: sensor, battery: null, contactLost: false, error: null });
    const adapter = await this.ready();
    if (epoch !== this.epoch) return;
    if (!adapter) {
      this.patch({ status: this.adapter ? "idle" : "unavailable", device: null });
      return;
    }
    await this.open(sensor, epoch);
  }

  async disconnect(): Promise<void> {
    this.epoch += 1;
    this.stopScan();
    await this.teardown();
    this.patch({
      status: this.adapter === null ? "unavailable" : "idle",
      device: null,
      battery: null,
      contactLost: false,
      error: null,
    });
  }

  private async teardown(): Promise<void> {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.releaseSubs();
    const id = this.state.device?.id;
    if (id && this.adapter) await this.adapter.cancelDeviceConnection(id).catch(() => {});
  }

  private releaseSubs(): void {
    const subs = this.subs;
    this.subs = [];
    for (const s of subs) s.remove();
  }

  private async open(sensor: FoundSensor, epoch: number): Promise<void> {
    const adapter = this.adapter;
    if (!adapter || epoch !== this.epoch) return;
    const run = ++this.run;
    const stale = () => epoch !== this.epoch || run !== this.run;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    try {
      if (!(await adapter.isDeviceConnected(sensor.id).catch(() => false))) {
        // First try: fail fast so the user gets an answer. Later tries stay pending in the OS,
        // which completes them when the sensor is back in range, also in the background.
        await adapter.connectToDevice(
          sensor.id,
          this.attempt === 0 ? { timeout: CONNECT_TIMEOUT_MS } : { autoConnect: true },
        );
      }
      if (stale()) return;
      await adapter.discoverAllServicesAndCharacteristicsForDevice(sensor.id);
      const services = await adapter.servicesForDevice(sensor.id);
      if (!services.some((s) => s.uuid.toLowerCase() === HR_SERVICE)) throw new NotAnHrSensor();
      if (stale()) return;
    } catch (err) {
      if (stale()) return;
      if (err instanceof NotAnHrSensor) {
        await this.disconnect();
        this.patch({ error: `${sensor.name} does not share heart rate. Turn on heart rate broadcast on it.` });
      } else if (this.state.status === "connecting") {
        await this.disconnect();
        this.patch({ error: `Could not connect to ${sensor.name}. Wake it, keep it close and try again.` });
      } else {
        this.dropped(sensor, epoch);
      }
      return;
    }

    this.releaseSubs();
    this.subs.push(
      adapter.onDeviceDisconnected(sensor.id, () => this.dropped(sensor, epoch)),
      adapter.monitorCharacteristicForDevice(sensor.id, HR_SERVICE, HR_MEASUREMENT, (error, c) => {
        if (stale()) return;
        if (error) this.dropped(sensor, epoch);
        else if (c?.value) this.receive(c.value);
      }),
    );
    this.attempt = 0;
    this.patch({ status: "connected", error: null, contactLost: false });
    void this.readBattery(adapter, sensor.id, epoch);
  }

  private receive(value: string): void {
    const bytes = decodeBase64(value);
    const m = bytes && parseHeartRateMeasurement(bytes);
    if (!m) return;
    const contactLost = m.contact === "lost";
    if (contactLost !== this.state.contactLost) this.patch({ contactLost });
    this.deps.onMeasurement(m);
  }

  private async readBattery(adapter: BleAdapter, id: string, epoch: number): Promise<void> {
    try {
      const c = await adapter.readCharacteristicForDevice(id, BATTERY_SERVICE, BATTERY_LEVEL);
      const level = c.value ? decodeBase64(c.value)?.[0] : undefined;
      if (epoch === this.epoch && level !== undefined && level <= 100) this.patch({ battery: level });
    } catch {
      // The battery service is optional
    }
  }

  /** Schedules a reconnect after an unexpected drop. Duplicate reports collapse into one. */
  private dropped(sensor: FoundSensor, epoch: number): void {
    if (epoch !== this.epoch || this.retryTimer) return;
    this.releaseSubs();
    this.patch({ status: "reconnecting", contactLost: false });
    const delay = RETRY_MS[Math.min(this.attempt, RETRY_MS.length - 1)];
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.open(sensor, epoch);
    }, delay);
  }
}
