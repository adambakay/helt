import { NextRequest, NextResponse } from "next/server";
import {
  exchangeWearableOAuthCode,
  isOAuthWearableProvider,
  syncWearableProvider,
} from "@/lib/integrations/wearables";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  const back = new URL("/settings", req.url);
  back.searchParams.set("tab", "connections");

  if (!isOAuthWearableProvider(provider)) {
    back.searchParams.set("error", `Unsupported provider: ${provider}`);
    return NextResponse.redirect(back);
  }

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) {
    back.searchParams.set("error", `${provider}: ${errorParam}`);
    return NextResponse.redirect(back);
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const cookieState = req.cookies.get(`helt_oauth_${provider}_state`)?.value;

  if (!code || !state || !cookieState || state !== cookieState) {
    back.searchParams.set("error", `Invalid ${provider} OAuth state. Try connecting again.`);
    return NextResponse.redirect(back);
  }

  try {
    await exchangeWearableOAuthCode(provider, code);
    // Run initial 30d sync in background-safe manner
    await syncWearableProvider(provider, 30);
    back.searchParams.set("connected", provider);
  } catch (err) {
    back.searchParams.set(
      "error",
      err instanceof Error ? err.message : `${provider} OAuth failed`,
    );
  }

  const res = NextResponse.redirect(back);
  res.cookies.delete(`helt_oauth_${provider}_state`);
  return res;
}
