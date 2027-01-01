import { NextRequest, NextResponse } from "next/server";
import { getUserHealthStatus, saveUserHealthStatus } from "@/lib/store";
import type { UserHealthStatusKind } from "@/types/health";

const VALID_STATUSES = new Set<UserHealthStatusKind>([
  "active",
  "sick",
  "injured",
  "on_break",
]);

export async function GET() {
  const status = await getUserHealthStatus();
  return NextResponse.json(status);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      status?: string;
      expiresAt?: string | null;
      note?: string | null;
    };

    const status = body.status as UserHealthStatusKind;
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Invalid status. Expected active, sick, injured, or on_break." },
        { status: 400 },
      );
    }

    let expiresAt: string | null = null;
    if (status !== "active" && typeof body.expiresAt === "string" && body.expiresAt.trim()) {
      const trimmed = body.expiresAt.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return NextResponse.json(
          { error: "expiresAt must be YYYY-MM-DD or null" },
          { status: 400 },
        );
      }
      expiresAt = trimmed;
    }

    const note =
      status !== "active" && typeof body.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 120)
        : null;

    const saved = await saveUserHealthStatus({ status, expiresAt, note });
    return NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save status" },
      { status: 400 },
    );
  }
}
