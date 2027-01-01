import { NextRequest, NextResponse } from "next/server";
import { filterByRange } from "@/lib/analytics";
import { errorResponse } from "@/lib/api-validation";
import { buildMobileWorkout, mobileWorkoutSchema } from "@/lib/mobile-workout";
import { getWorkouts, reclassifyWorkout, saveMobileWorkout } from "@/lib/store";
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

/** Saves a completed session from the Helt mobile app (strength, cardio or recovery). */
export async function POST(req: NextRequest) {
  try {
    const input = mobileWorkoutSchema.parse(await req.json());
    const workout = await saveMobileWorkout(buildMobileWorkout(input));
    return NextResponse.json({ workout }, { status: 201 });
  } catch (err) {
    return errorResponse(err, "Saving workout");
  }
}
