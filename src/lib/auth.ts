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

export function isAuthEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD && process.env.APP_PASSWORD.trim().length > 0);
}

export async function verifyPassword(candidate: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD?.trim();
  if (!expected) return true;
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
