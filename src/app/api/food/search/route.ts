import { NextRequest, NextResponse } from "next/server";
import { searchFoodDatabase } from "@/lib/integrations/food-database";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") ?? searchParams.get("barcode") ?? "").trim();
  const gramsRaw = searchParams.get("grams");
  const grams = gramsRaw ? Number(gramsRaw) : 100;

  if (!query) {
    return NextResponse.json({ results: [], errors: [] });
  }

  const data = await searchFoodDatabase({
    query,
    grams: Number.isFinite(grams) && grams > 0 ? grams : 100,
    limit: 8,
  });

  return NextResponse.json(data);
}
