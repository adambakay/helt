import { NextRequest, NextResponse } from "next/server";

interface AiEstimateRequest {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
}

interface AiFoodEstimate {
  description: string;
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  confidence: "high" | "medium" | "low";
}

const SYSTEM_PROMPT = `You are a registered dietitian and nutrition estimation engine for a personal health tracker.
Given a meal photo, a nutrition label photo, and/or a natural-language meal description, estimate the total nutrition as accurately as possible.
Include key whole-food ingredients in the description (e.g. "Grilled salmon (200g), jasmine rice (150g), steamed broccoli, olive oil") so downstream AHEI diet-quality scoring can identify vegetables, whole grains, lean protein, healthy fats, or ultra-processed items.

Respond ONLY with a valid JSON object matching this exact schema:
{
  "description": "concise readable meal description with key ingredients and estimated portions",
  "mealType": "breakfast" | "lunch" | "dinner" | "snack",
  "calories": integer,
  "proteinG": number (1 decimal),
  "carbsG": number (1 decimal),
  "fatG": number (1 decimal),
  "fiberG": number (1 decimal),
  "confidence": "high" | "medium" | "low"
}`;

export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "AI meal estimation requires OPENAI_API_KEY to be set in your server environment.",
      },
      { status: 501 },
    );
  }

  let body: AiEstimateRequest;
  try {
    body = (await req.json()) as AiEstimateRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = body.text?.trim() ?? "";
  const imageBase64 = body.imageBase64?.trim() ?? "";
  const mimeType = body.mimeType?.trim() || "image/jpeg";

  if (!text && !imageBase64) {
    return NextResponse.json(
      { error: "Provide a meal description, a photo, or both." },
      { status: 400 },
    );
  }

  if (imageBase64.length > 6_000_000) {
    return NextResponse.json(
      { error: "Image is too large. Please use a smaller photo." },
      { status: 413 },
    );
  }

  const userContent: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string; detail: "auto" } }
  > = [];

  if (text) {
    userContent.push({
      type: "text",
      text: imageBase64
        ? `User note about this meal photo: ${text}`
        : `Estimate nutrition for this meal: ${text}`,
    });
  } else {
    userContent.push({
      type: "text",
      text: "Estimate the total nutrition and ingredients for this meal photo.",
    });
  }

  if (imageBase64) {
    const dataUrl = imageBase64.startsWith("data:")
      ? imageBase64
      : `data:${mimeType};base64,${imageBase64}`;
    userContent.push({
      type: "image_url",
      image_url: { url: dataUrl, detail: "auto" },
    });
  }

  const model = process.env.OPENAI_FOOD_MODEL?.trim() || "gpt-4o-mini";

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `OpenAI API error (${res.status}): ${errText.slice(0, 200)}` },
        { status: 502 },
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) {
      return NextResponse.json({ error: "Empty response from OpenAI" }, { status: 502 });
    }

    const parsed = JSON.parse(raw) as Partial<AiFoodEstimate>;
    const validMealTypes = new Set(["breakfast", "lunch", "dinner", "snack"]);
    const round1 = (n: unknown) =>
      typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.round(n * 10) / 10) : 0;

    const estimate: AiFoodEstimate = {
      description:
        typeof parsed.description === "string" && parsed.description.trim()
          ? parsed.description.trim()
          : text || "Logged meal",
      mealType: validMealTypes.has(String(parsed.mealType))
        ? (parsed.mealType as AiFoodEstimate["mealType"])
        : "lunch",
      calories:
        typeof parsed.calories === "number" && Number.isFinite(parsed.calories)
          ? Math.max(0, Math.round(parsed.calories))
          : 0,
      proteinG: round1(parsed.proteinG),
      carbsG: round1(parsed.carbsG),
      fatG: round1(parsed.fatG),
      fiberG:
        typeof parsed.fiberG === "number" && Number.isFinite(parsed.fiberG)
          ? Math.max(0, Math.round(parsed.fiberG * 10) / 10)
          : null,
      confidence:
        parsed.confidence === "high" || parsed.confidence === "low"
          ? parsed.confidence
          : "medium",
    };

    return NextResponse.json({ estimate, model });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to estimate meal" },
      { status: 500 },
    );
  }
}
