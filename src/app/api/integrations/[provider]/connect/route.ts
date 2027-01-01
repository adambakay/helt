import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getWearableOAuthAuthUrl,
  isOAuthWearableProvider,
} from "@/lib/integrations/wearables";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (!isOAuthWearableProvider(provider)) {
    return NextResponse.json({ error: `Unsupported OAuth provider: ${provider}` }, { status: 400 });
  }

  try {
    const state = crypto.randomBytes(16).toString("hex");
    const url = getWearableOAuthAuthUrl(provider, state);
    const res = NextResponse.redirect(url);
    res.cookies.set(`helt_oauth_${provider}_state`, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.nextUrl.protocol === "https:",
      maxAge: 600,
      path: "/",
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Provider not configured";
    const back = new URL("/settings", req.url);
    back.searchParams.set("tab", "connections");
    back.searchParams.set("error", msg);
    return NextResponse.redirect(back);
  }
}
