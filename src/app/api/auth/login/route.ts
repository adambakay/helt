import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  isAuthEnabled,
  isPasswordLoginConfigured,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
  verifyPassword,
} from "@/lib/auth";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000; // 15 minutes

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const failedByIp = new Map<string, RateLimitEntry>();

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function pruneExpired(now: number) {
  if (failedByIp.size < 200) return;
  for (const [ip, entry] of failedByIp.entries()) {
    if (entry.resetAt <= now) failedByIp.delete(ip);
  }
}

export async function POST(req: NextRequest) {
  if (isAuthEnabled() && !isPasswordLoginConfigured()) {
    return NextResponse.json(
      { error: "Dashboard sign-in is off. Set APP_PASSWORD on the server to turn it on." },
      { status: 503 },
    );
  }

  const now = Date.now();
  pruneExpired(now);

  const ip = getClientIp(req);
  const existing = failedByIp.get(ip);
  if (existing && existing.resetAt > now && existing.count >= MAX_FAILED_ATTEMPTS) {
    const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    const retryMin = Math.max(1, Math.ceil(retrySec / 60));
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${retryMin} min.` },
      {
        status: 429,
        headers: { "Retry-After": String(retrySec) },
      },
    );
  }

  try {
    const body = (await req.json()) as { password?: string };
    const password = typeof body.password === "string" ? body.password : "";
    const ok = await verifyPassword(password);
    if (!ok) {
      const nextCount = existing && existing.resetAt > now ? existing.count + 1 : 1;
      const resetAt = existing && existing.resetAt > now ? existing.resetAt : now + WINDOW_MS;
      failedByIp.set(ip, { count: nextCount, resetAt });

      const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - nextCount);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Incorrect password. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
              : "Too many failed attempts. Try again in 15 min.",
        },
        { status: remaining > 0 ? 401 : 429 },
      );
    }

    failedByIp.delete(ip);
    const token = await createSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SEC,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
