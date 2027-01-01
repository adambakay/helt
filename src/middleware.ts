import { NextRequest, NextResponse } from "next/server";
import {
  isAuthEnabled,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";

const PUBLIC_PATHS = new Set([
  "/login",
  "/privacy",
  "/manifest.json",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/apple-icon.png",
  "/favicon.ico",
  "/robots.txt",
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/mcp",
  "/api/ingest/apple-health",
  "/api/cron/sync",
]);

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function hasValidApiKey(req: NextRequest): boolean {
  const key = process.env.MCP_API_KEY?.trim();
  if (!key) return false;
  const auth = req.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ") && timingSafeEqualStr(auth.slice(7).trim(), key)) {
    return true;
  }
  const headerKey = req.headers.get("x-api-key")?.trim();
  if (headerKey && timingSafeEqualStr(headerKey, key)) {
    return true;
  }
  return false;
}

function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return res;
}

export async function middleware(req: NextRequest) {
  if (!isAuthEnabled()) {
    return withSecurityHeaders(NextResponse.next());
  }

  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/_next/") || PUBLIC_PATHS.has(pathname)) {
    return withSecurityHeaders(NextResponse.next());
  }

  // Allow machine-to-machine API requests authenticated with MCP_API_KEY
  if (pathname.startsWith("/api/") && hasValidApiKey(req)) {
    return withSecurityHeaders(NextResponse.next());
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return withSecurityHeaders(NextResponse.next());
  }

  if (pathname.startsWith("/api/")) {
    return withSecurityHeaders(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    );
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", pathname);
  }
  return withSecurityHeaders(NextResponse.redirect(loginUrl));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
