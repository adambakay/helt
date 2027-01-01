import { NextRequest, NextResponse } from "next/server";
import { isDirectWearableProvider } from "@/lib/integrations/providers";
import { syncWearableProvider } from "@/lib/integrations/wearables";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (!isDirectWearableProvider(provider)) {
    return NextResponse.json(
      { error: `Unsupported wearable sync provider: ${provider}` },
      { status: 400 },
    );
  }

  let days = 30;
  try {
    const body = (await req.json()) as { days?: number };
    if (typeof body?.days === "number" && body.days >= 1 && body.days <= 365) {
      days = Math.round(body.days);
    }
  } catch {
    // default 30 days
  }

  const result = await syncWearableProvider(provider, days);
  return NextResponse.json(result, { status: result.error ? 500 : 200 });
}
