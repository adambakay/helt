import { NextRequest, NextResponse } from "next/server";
import { syncHevyWorkouts } from "@/lib/integrations/hevy";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const maxPages = typeof body?.maxPages === "number" ? Math.min(50, Math.max(1, body.maxPages)) : 10;
  const run = await syncHevyWorkouts(maxPages);
  return NextResponse.json({ syncRun: run }, { status: run.status === "success" ? 200 : 400 });
}
