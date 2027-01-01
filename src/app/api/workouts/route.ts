import { NextRequest, NextResponse } from "next/server";
import { filterByRange } from "@/lib/analytics";
import {
  createManualActivity,
  getWorkouts,
  reclassifyWorkout,
} from "@/lib/store";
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

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      id?: string;
      activityType?: string;
      title?: string;
    };
    if (!body.id || !body.activityType) {
      return NextResponse.json(
        { error: "Missing required fields: id and activityType" },
        { status: 400 },
      );
    }
    const updated = await reclassifyWorkout(body.id, body.activityType, body.title);
    if (!updated) {
      return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    }
    return NextResponse.json({ workout: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reclassify workout" },
      { status: 400 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      activityType?: string;
      title?: string;
      durationMin?: number;
      date?: string;
      startedAt?: string;
      avgHrBpm?: number | null;
      activeKcal?: number | null;
      notes?: string | null;
    };
    if (!body.activityType || !body.durationMin || body.durationMin <= 0) {
      return NextResponse.json(
        { error: "Missing required fields: activityType and positive durationMin" },
        { status: 400 },
      );
    }
    const created = await createManualActivity({
      activityType: body.activityType,
      title: body.title,
      durationMin: body.durationMin,
      date: body.date,
      startedAt: body.startedAt,
      avgHrBpm: body.avgHrBpm ?? null,
      activeKcal: body.activeKcal ?? null,
      notes: body.notes ?? null,
    });
    return NextResponse.json({ workout: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to log activity" },
      { status: 400 },
    );
  }
}
