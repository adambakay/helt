import { NextRequest, NextResponse } from "next/server";
import { syncGoogleHealth } from "@/lib/integrations/google-health";
import { syncHevyWorkouts } from "@/lib/integrations/hevy";

export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (expected) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${expected}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const [google, hevy] = await Promise.all([
    syncGoogleHealth(14),
    syncHevyWorkouts(3),
  ]);

  return NextResponse.json({ google, hevy });
}
