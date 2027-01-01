import { NextRequest, NextResponse } from "next/server";
import { filterByRange } from "@/lib/analytics";
import { getWorkouts } from "@/lib/store";
import type { TimeRangeKey } from "@/types/health";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const range = (searchParams.get("range") as TimeRangeKey | null) ?? "180d";
  const workouts = await getWorkouts();
  const filtered = filterByRange(workouts, range).sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  return NextResponse.json({ workouts: filtered, totalCount: workouts.length });
}
