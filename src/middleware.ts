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
  "/favicon.ico",
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/mcp",
  "/api/ingest/apple-health",
  "/api/cron/sync",
]);

function hasValidApiKey(req: NextRequest): boolean {
  const key = process.env.MCP_API_KEY?.trim();
  if (!key) return false;
  const auth = req.headers.get("authorization");
  const headerKey = req.headers.get("x-api-key");
  return auth === `Bearer ${key}` || headerKey === key;
}

export async function middleware(req: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  if (
    pathname.startsWith("/_next/") ||
    PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  // Allow machine-to-machine API requests authenticated with MCP_API_KEY
  if (pathname.startsWith("/api/") && hasValidApiKey(req)) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", pathname);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
