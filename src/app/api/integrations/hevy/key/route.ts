import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveHevyApiKey } from "@/lib/integrations/hevy";

const schema = z.object({
  apiKey: z.string().min(8).max(256),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { apiKey } = schema.parse(body);
    await saveHevyApiKey(apiKey);
    return NextResponse.json({ saved: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid API key" },
      { status: 400 },
    );
  }
}
