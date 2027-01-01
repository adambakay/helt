import { NextRequest, NextResponse } from "next/server";
import { exchangeGoogleCode } from "@/lib/integrations/google-health";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const base = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

  if (error) {
    return NextResponse.redirect(`${base}/settings?google_error=${encodeURIComponent(error)}`);
  }
  if (!code) {
    return NextResponse.redirect(`${base}/settings?google_error=missing_code`);
  }

  try {
    await exchangeGoogleCode(code);
    return NextResponse.redirect(`${base}/settings?google=connected`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_failed";
    return NextResponse.redirect(`${base}/settings?google_error=${encodeURIComponent(msg)}`);
  }
}
