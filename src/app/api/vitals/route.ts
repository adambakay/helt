import { NextRequest, NextResponse } from "next/server";
import { filterByRange } from "@/lib/analytics";
import { getVitals } from "@/lib/store";
import type { TimeRangeKey } from "@/types/health";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const range = (searchParams.get("range") as TimeRangeKey | null) ?? "90d";
  const startDate = searchParams.get("startDate") ?? undefined;
  const endDate = searchParams.get("endDate") ?? undefined;

  const vitals = await getVitals({ startDate, endDate });
  const filtered = startDate || endDate ? vitals : filterByRange(vitals, range);
  return NextResponse.json({ vitals: filtered, totalCount: vitals.length });
}
