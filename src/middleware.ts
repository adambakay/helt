import { NextRequest, NextResponse } from "next/server";
import {
  isAuthEnabled,
  isClosedForMissingSecret,
  isMobileApiPath,
  SESSION_COOKIE_NAME,
  verifyApiKeyHeader,
  verifyBearerAuthorization,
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

async function hasValidApiKey(req: NextRequest): Promise<boolean> {
  return (
    (await verifyBearerAuthorization(req.headers.get("authorization"))) ||
    (await verifyApiKeyHeader(req.headers.get("x-api-key")))
  );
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

const unauthorized = () =>
  withSecurityHeaders(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // The routes check this too. Here it also covers deployments without a dashboard lock.
  if (isClosedForMissingSecret(pathname)) return unauthorized();

  if (!isAuthEnabled()) {
    return withSecurityHeaders(NextResponse.next());
  }

  if (pathname.startsWith("/_next/") || PUBLIC_PATHS.has(pathname)) {
    return withSecurityHeaders(NextResponse.next());
  }

  // API keys (Bearer or X-Api-Key) open the routes the mobile app uses and nothing else
  if (isMobileApiPath(pathname) && (await hasValidApiKey(req))) {
    return withSecurityHeaders(NextResponse.next());
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return withSecurityHeaders(NextResponse.next());
  }

  if (pathname.startsWith("/api/")) {
    return unauthorized();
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
