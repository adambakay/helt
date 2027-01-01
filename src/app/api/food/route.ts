import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createFoodLog, deleteFoodLog, getFoodLogs } from "@/lib/store";

const createFoodSchema = z.object({
  description: z.string().min(1).max(400),
  calories: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(1000),
  fatG: z.number().min(0).max(500),
  fiberG: z.number().min(0).max(200).nullable().optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).default("snack"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const startDate = searchParams.get("startDate") ?? undefined;
  const endDate = searchParams.get("endDate") ?? undefined;
  const logs = await getFoodLogs({ startDate, endDate });
  return NextResponse.json({ foodLogs: logs });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createFoodSchema.parse(body);
    const created = await createFoodLog({
      ...parsed,
      source: "ui",
    });
    return NextResponse.json({ foodLog: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid food log payload" },
      { status: 400 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id query parameter" }, { status: 400 });
  }
  const deleted = await deleteFoodLog(id);
  return NextResponse.json({ deleted });
}
