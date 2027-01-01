import { NextRequest, NextResponse } from "next/server";
import { deleteOAuthToken, saveOAuthToken } from "@/lib/store";
import { isDirectWearableProvider } from "@/lib/integrations/providers";
import { syncWearableProvider } from "@/lib/integrations/wearables";
import type { IntegrationProviderId } from "@/types/health";

const ALL_DISCONNECTABLE: IntegrationProviderId[] = [
  "google_health",
  "hevy",
  "oura",
  "whoop",
  "polar",
  "withings",
  "strava",
  "ultrahuman",
];

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (provider !== "oura" && provider !== "ultrahuman") {
    return NextResponse.json(
      { error: `Token auth is only supported for oura and ultrahuman` },
      { status: 400 },
    );
  }

  try {
    const body = (await req.json()) as { token?: string; email?: string };
    const token = body.token?.trim();
    const email = body.email?.trim() || null;

    if (!token) {
      return NextResponse.json({ error: "API token is required." }, { status: 400 });
    }
    if (provider === "ultrahuman" && !email) {
      return NextResponse.json(
        { error: "Ultrahuman account email is required." },
        { status: 400 },
      );
    }

    await saveOAuthToken({
      provider,
      accessToken: token,
      refreshToken: null,
      expiresAt: null,
      scope: email,
      updatedAt: new Date().toISOString(),
    });

    const sync = await syncWearableProvider(provider, 30);
    return NextResponse.json({ ok: true, sync });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save token" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (!ALL_DISCONNECTABLE.includes(provider as IntegrationProviderId)) {
    return NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 });
  }
  await deleteOAuthToken(provider as IntegrationProviderId);
  return NextResponse.json({
    ok: true,
    disconnected: provider,
    directWearable: isDirectWearableProvider(provider),
  });
}
