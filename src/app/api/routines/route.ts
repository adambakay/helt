import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, idSchema, optionalText, requiredText } from "@/lib/api-validation";
import { deleteRoutine, getRoutines, saveRoutine } from "@/lib/store";

export const dynamic = "force-dynamic";

const routineSchema = z
  .object({
    id: idSchema.optional(),
    name: requiredText(80),
    notes: optionalText(500, true),
    exercises: z
      .array(
        z
          .object({
            name: requiredText(120),
            muscleGroup: optionalText(40),
            targetSets: z.number().int().min(1).max(20),
            targetReps: requiredText(20),
            restSec: z
              .number()
              .int()
              .min(0)
              .max(1800)
              .nullish()
              .transform((v) => v ?? undefined),
          })
          .strict(),
      )
      .min(1)
      .max(50),
    // Accepted so clients can send back a fetched routine; the server sets its own value
    updatedAt: z.unknown().optional(),
  })
  .strict();

export async function GET() {
  try {
    return NextResponse.json({ routines: await getRoutines() });
  } catch (err) {
    return errorResponse(err, "Loading routines");
  }
}

export async function POST(req: NextRequest) {
  try {
    const { id, name, notes, exercises } = routineSchema.parse(await req.json());
    const routine = await saveRoutine({ id, name, notes, exercises });
    return NextResponse.json({ routine }, { status: 201 });
  } catch (err) {
    return errorResponse(err, "Saving routine");
  }
}

export async function DELETE(req: NextRequest) {
  const id = idSchema.safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) {
    return NextResponse.json({ error: "Missing or invalid id query parameter" }, { status: 400 });
  }
  try {
    return NextResponse.json({ deleted: await deleteRoutine(id.data) });
  } catch (err) {
    return errorResponse(err, "Deleting routine");
  }
}
