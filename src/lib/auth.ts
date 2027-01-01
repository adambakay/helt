export const SESSION_COOKIE_NAME = "baseline_session";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return toHex(new Uint8Array(sig));
}

function getSigningSecret(): string | null {
  const pwd = process.env.APP_PASSWORD?.trim();
  if (!pwd) return null;
  const salt = process.env.MCP_API_KEY?.trim() || "baseline-session-v1";
  return `${pwd}:${salt}`;
}

const isSet = (value: string | undefined) => Boolean(value?.trim());

/** A mobile key alone also protects the app, or its data would be public without the key. */
export function isAuthEnabled(): boolean {
  return isSet(process.env.APP_PASSWORD) || isSet(process.env.MOBILE_API_KEY);
}

/** False when only MOBILE_API_KEY protects the app: nobody can sign in to the dashboard. */
export function isPasswordLoginConfigured(): boolean {
  return isSet(process.env.APP_PASSWORD);
}

/** A local demo: synthetic data, no database and no secret of any kind configured. */
export function isOpenDemo(): boolean {
  return ![
    process.env.DATABASE_URL,
    process.env.APP_PASSWORD,
    process.env.SESSION_SECRET,
    process.env.MOBILE_API_KEY,
    process.env.MCP_API_KEY,
    process.env.APPLE_HEALTH_INGEST_KEY,
    process.env.CRON_SECRET,
  ].some(isSet);
}

/**
 * Routes that check their own secret instead of the session cookie. Without that secret they
 * are closed, except in the open demo.
 */
export function isClosedForMissingSecret(pathname: string): boolean {
  if (pathname === "/api/mcp") return !isSet(process.env.MCP_API_KEY) && !isOpenDemo();
  if (pathname === "/api/ingest/apple-health") {
    return !isSet(process.env.APPLE_HEALTH_INGEST_KEY) && !isOpenDemo();
  }
  return false;
}

export async function verifyPassword(candidate: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD?.trim();
  if (!expected) return !isAuthEnabled();
  const [h1, h2] = await Promise.all([
    hmacSign(candidate, "baseline-pwd-check"),
    hmacSign(expected, "baseline-pwd-check"),
  ]);
  return timingSafeEqualStr(h1, h2);
}

export async function createSessionToken(): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) throw new Error("APP_PASSWORD is not configured");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = `v1.${expiresAt}`;
  const sig = await hmacSign(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!isAuthEnabled()) return true;
  if (!token) return false;
  const secret = getSigningSecret();
  if (!secret) return false;

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = await hmacSign(payload, secret);
  return timingSafeEqualStr(parts[2], expectedSig);
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

/**
 * Compares a candidate against every configured key. Both sides are hashed to a fixed
 * 32 bytes first, so neither key length nor the matching position affects timing.
 * Uses Web Crypto only (runs in the Edge middleware). Unset/blank keys never match.
 */
async function matchesAnyKey(
  candidate: string | null | undefined,
  keys: Array<string | undefined>,
): Promise<boolean> {
  const value = candidate?.trim();
  if (!value) return false;
  const configured = keys.map((k) => k?.trim()).filter((k): k is string => Boolean(k));
  if (configured.length === 0) return false;

  const actual = await sha256(value);
  let matched = false;
  for (const key of configured) {
    const expected = await sha256(key);
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
    // No early exit: always check every configured key
    if (diff === 0) matched = true;
  }
  return matched;
}

const MOBILE_API_PATHS = new Set([
  "/api/routines",
  "/api/workouts",
  "/api/food",
  "/api/vitals",
  "/api/profile",
  "/api/status",
  "/api/sync/quick",
]);

/**
 * The only routes an API key opens. Everything else, above all /api/integrations/*, needs a
 * dashboard session, so a key taken from a phone cannot change or disconnect data sources.
 */
export function isMobileApiPath(pathname: string): boolean {
  return (
    MOBILE_API_PATHS.has(pathname) ||
    pathname.startsWith("/api/mobile/") ||
    pathname.startsWith("/api/food/")
  );
}

/** Validates `Authorization: Bearer <MOBILE_API_KEY | MCP_API_KEY>`. */
export async function verifyBearerAuthorization(header: string | null): Promise<boolean> {
  const token = header?.match(/^Bearer +(\S+) *$/i)?.[1];
  return matchesAnyKey(token, [process.env.MOBILE_API_KEY, process.env.MCP_API_KEY]);
}

/** Validates the machine-to-machine `X-Api-Key: <MCP_API_KEY>` header. */
export async function verifyApiKeyHeader(header: string | null): Promise<boolean> {
  return matchesAnyKey(header, [process.env.MCP_API_KEY]);
}
