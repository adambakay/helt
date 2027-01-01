import { NextResponse } from "next/server";
import { buildGoogleAuthUrl } from "@/lib/integrations/google-health";

export async function GET() {
  try {
    const url = buildGoogleAuthUrl();
    return NextResponse.redirect(url);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Google OAuth not configured" },
      { status: 400 },
    );
  }
}
