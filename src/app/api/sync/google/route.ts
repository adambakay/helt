import { NextRequest, NextResponse } from "next/server";
import { syncGoogleHealth } from "@/lib/integrations/google-health";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const days = typeof body?.days === "number" ? Math.min(365, Math.max(1, body.days)) : 30;
  const run = await syncGoogleHealth(days);
  return NextResponse.json({ syncRun: run }, { status: run.status === "success" ? 200 : 400 });
}
