import { NextRequest, NextResponse } from "next/server";
import { getUserProfile, saveUserProfile } from "@/lib/store";
import type { BiologicalSex } from "@/types/health";

const VALID_SEX = new Set<BiologicalSex>(["male", "female", "not_specified"]);

export async function GET() {
  const profile = await getUserProfile();
  return NextResponse.json(profile);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      birthDate?: string;
      sex?: BiologicalSex;
      heightCm?: number;
      units?: "metric" | "imperial";
      calorieTarget?: number;
      proteinTargetG?: number;
      carbsTargetG?: number;
      fatTargetG?: number;
    };

    const current = await getUserProfile();
    const birthDate =
      typeof body.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.birthDate.trim())
        ? body.birthDate.trim()
        : current.birthDate;
    const sex =
      typeof body.sex === "string" && VALID_SEX.has(body.sex as BiologicalSex)
        ? (body.sex as BiologicalSex)
        : current.sex;
    const heightCm =
      typeof body.heightCm === "number" && body.heightCm >= 120 && body.heightCm <= 230
        ? Math.round(body.heightCm)
        : current.heightCm;
    const units =
      body.units === "imperial" || body.units === "metric" ? body.units : current.units;
    const calorieTarget =
      typeof body.calorieTarget === "number" &&
      body.calorieTarget >= 800 &&
      body.calorieTarget <= 8000
        ? Math.round(body.calorieTarget)
        : current.calorieTarget;
    const proteinTargetG =
      typeof body.proteinTargetG === "number" &&
      body.proteinTargetG >= 20 &&
      body.proteinTargetG <= 500
        ? Math.round(body.proteinTargetG)
        : current.proteinTargetG;
    const carbsTargetG =
      typeof body.carbsTargetG === "number" &&
      body.carbsTargetG >= 0 &&
      body.carbsTargetG <= 1000
        ? Math.round(body.carbsTargetG)
        : current.carbsTargetG;
    const fatTargetG =
      typeof body.fatTargetG === "number" &&
      body.fatTargetG >= 15 &&
      body.fatTargetG <= 300
        ? Math.round(body.fatTargetG)
        : current.fatTargetG;

    const saved = await saveUserProfile({
      birthDate,
      sex,
      heightCm,
      units,
      calorieTarget,
      proteinTargetG,
      carbsTargetG,
      fatTargetG,
    });
    return NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save profile" },
      { status: 400 },
    );
  }
}
