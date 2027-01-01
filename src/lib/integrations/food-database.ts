export interface FoodMacros {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
}

export interface FoodSearchItem {
  source: "usda_fdc" | "open_food_facts";
  id: string;
  name: string;
  brand: string | null;
  dataType: string | null;
  servingSize: string | null;
  /** Parsed single-serving or single-package weight in grams/ml (e.g. 330 for a 330ml bottle) */
  servingGrams?: number | null;
  per100g: FoodMacros;
  scaled?: {
    grams: number;
    macros: FoodMacros;
  };
}

export interface FoodSearchResponse {
  query: string;
  grams: number | null;
  results: FoodSearchItem[];
  sourcesQueried: string[];
  errors: string[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function scaleMacros(per100g: FoodMacros, grams: number): FoodMacros {
  const factor = grams / 100;
  return {
    calories: Math.round(per100g.calories * factor),
    proteinG: round1(per100g.proteinG * factor),
    carbsG: round1(per100g.carbsG * factor),
    fatG: round1(per100g.fatG * factor),
    fiberG: per100g.fiberG !== null ? round1(per100g.fiberG * factor) : null,
  };
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

interface UsdaNutrient {
  nutrientId?: number;
  nutrientNumber?: string;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFood {
  fdcId: number;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  dataType?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  foodNutrients?: UsdaNutrient[];
}

function extractUsdaMacros(nutrients: UsdaNutrient[] = []): FoodMacros | null {
  const find = (ids: number[], numbers: string[], nameSubstr: string, unit?: string): number | null => {
    for (const n of nutrients) {
      if (unit && (n.unitName ?? "").toLowerCase() !== unit.toLowerCase()) continue;
      if (n.nutrientId && ids.includes(n.nutrientId)) return toNumber(n.value);
      if (n.nutrientNumber && numbers.includes(n.nutrientNumber)) return toNumber(n.value);
    }
    for (const n of nutrients) {
      if (unit && (n.unitName ?? "").toLowerCase() !== unit.toLowerCase()) continue;
      if ((n.nutrientName ?? "").toLowerCase().includes(nameSubstr)) {
        return toNumber(n.value);
      }
    }
    return null;
  };

  const calories =
    find([1008, 2047, 2048], ["208", "957", "958"], "energy", "kcal") ??
    find([1008], ["208"], "energy");
  const proteinG = find([1003], ["203"], "protein");
  const carbsG = find([1005], ["205"], "carbohydrate");
  const fatG = find([1004], ["204"], "total lipid");
  const fiberG = find([1079], ["291"], "fiber");

  if (calories === null && proteinG === null && carbsG === null && fatG === null) {
    return null;
  }

  return {
    calories: Math.max(0, Math.round(calories ?? 0)),
    proteinG: Math.max(0, round1(proteinG ?? 0)),
    carbsG: Math.max(0, round1(carbsG ?? 0)),
    fatG: Math.max(0, round1(fatG ?? 0)),
    fiberG: fiberG !== null ? Math.max(0, round1(fiberG)) : null,
  };
}

async function searchUsdaFdc(
  query: string,
  limit: number,
  dataTypes: string[] = ["Foundation", "SR Legacy", "Survey (FNDDS)"],
): Promise<FoodSearchItem[]> {
  const apiKey = process.env.USDA_FDC_API_KEY?.trim() || "DEMO_KEY";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(
      `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query,
          pageSize: Math.min(10, Math.max(3, limit)),
          dataType: dataTypes,
        }),
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      throw new Error(`USDA FDC HTTP ${res.status}`);
    }
    const body = (await res.json()) as { foods?: UsdaFood[] };
    const items: FoodSearchItem[] = [];
    for (const f of body.foods ?? []) {
      const per100g = extractUsdaMacros(f.foodNutrients);
      if (!per100g) continue;
      items.push({
        source: "usda_fdc",
        id: `usda:${f.fdcId}`,
        name: f.description ?? "Unnamed food",
        brand: f.brandName ?? f.brandOwner ?? null,
        dataType: f.dataType ?? null,
        servingSize:
          f.servingSize && f.servingSizeUnit
            ? `${f.servingSize} ${f.servingSizeUnit}`
            : "100 g",
        servingGrams:
          f.servingSize &&
          f.servingSize >= 10 &&
          f.servingSize <= 600 &&
          /^(g|gr|gram|grams|ml|milliliter|milliliters)$/i.test((f.servingSizeUnit ?? "").trim())
            ? Math.round(f.servingSize)
            : null,
        per100g,
      });
      if (items.length >= limit) break;
    }
    return items;
  } finally {
    clearTimeout(timer);
  }
}

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  product_quantity?: number | string;
  quantity?: string;
  nutriments?: Record<string, unknown>;
}

function parseGramsFromText(text?: string | null): number | null {
  if (!text) return null;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml|cl)\b/i);
  if (!match) return null;
  let val = Number(match[1].replace(",", "."));
  if (!Number.isFinite(val)) return null;
  if (match[2].toLowerCase() === "cl") val *= 10;
  return val >= 10 && val <= 650 ? Math.round(val) : null;
}

function resolveOffServingGrams(p: OffProduct): number | null {
  const sq = toNumber(p.serving_quantity);
  if (sq !== null && sq >= 10 && sq <= 650) return Math.round(sq);
  const fromServing = parseGramsFromText(p.serving_size);
  if (fromServing !== null) return fromServing;
  const pq = toNumber(p.product_quantity);
  if (pq !== null && pq >= 10 && pq <= 650) return Math.round(pq);
  const fromQty = parseGramsFromText(p.quantity);
  if (fromQty !== null) return fromQty;
  return null;
}

function parseOffProduct(p: OffProduct): FoodSearchItem | null {
  const n = p.nutriments;
  if (!n) return null;

  const kcal =
    toNumber(n["energy-kcal_100g"]) ??
    toNumber(n["energy-kcal"]) ??
    (() => {
      const kj = toNumber(n["energy-kj_100g"]) ?? toNumber(n["energy_100g"]);
      return kj !== null ? kj / 4.184 : null;
    })();
  const protein = toNumber(n["proteins_100g"]);
  const carbs = toNumber(n["carbohydrates_100g"]);
  const fat = toNumber(n["fat_100g"]);
  const fiber = toNumber(n["fiber_100g"]);

  if (kcal === null && protein === null && carbs === null && fat === null) {
    return null;
  }

  const name = (p.product_name || p.product_name_en || "").trim();
  if (!name) return null;

  const brand = Array.isArray(p.brands)
    ? p.brands.filter(Boolean).join(", ") || null
    : typeof p.brands === "string"
      ? p.brands.trim() || null
      : null;

  const servingGrams = resolveOffServingGrams(p);

  return {
    source: "open_food_facts",
    id: `off:${p.code ?? name}`,
    name,
    brand,
    dataType: "Packaged / Label",
    servingSize:
      typeof p.serving_size === "string" && p.serving_size.trim()
        ? p.serving_size.trim()
        : typeof p.quantity === "string" && p.quantity.trim()
          ? p.quantity.trim()
          : servingGrams
            ? `${servingGrams} g`
            : "100 g",
    servingGrams,
    per100g: {
      calories: Math.max(0, Math.round(kcal ?? 0)),
      proteinG: Math.max(0, round1(protein ?? 0)),
      carbsG: Math.max(0, round1(carbs ?? 0)),
      fatG: Math.max(0, round1(fat ?? 0)),
      fiberG: fiber !== null ? Math.max(0, round1(fiber)) : null,
    },
  };
}

async function searchOpenFoodFacts(query: string, limit: number): Promise<FoodSearchItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  const headers = {
    Accept: "application/json",
    "User-Agent": "BaselineHealth/1.0 (personal-health-dashboard)",
  };

  try {
    const trimmed = query.trim();
    // Exact barcode lookup when query is 8-14 digits
    if (/^\d{8,14}$/.test(trimmed)) {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${trimmed}.json?fields=code,product_name,product_name_en,brands,serving_size,serving_quantity,product_quantity,quantity,nutriments`,
        { headers, signal: controller.signal },
      );
      if (!res.ok) throw new Error(`Open Food Facts HTTP ${res.status}`);
      const body = (await res.json()) as { status?: number; product?: OffProduct };
      if (body.status === 1 && body.product) {
        const parsed = parseOffProduct(body.product);
        return parsed ? [parsed] : [];
      }
      return [];
    }

    const params = new URLSearchParams({
      q: trimmed,
      page_size: String(Math.min(12, Math.max(4, limit * 2))),
      fields: "code,product_name,product_name_en,brands,serving_size,serving_quantity,product_quantity,quantity,nutriments",
    });
    const res = await fetch(
      `https://search.openfoodfacts.org/search?${params.toString()}`,
      { headers, signal: controller.signal },
    );
    if (!res.ok) throw new Error(`Open Food Facts HTTP ${res.status}`);
    const body = (await res.json()) as { hits?: OffProduct[]; products?: OffProduct[] };
    const items: FoodSearchItem[] = [];
    for (const p of body.hits ?? body.products ?? []) {
      const parsed = parseOffProduct(p);
      if (!parsed) continue;
      items.push(parsed);
      if (items.length >= limit) break;
    }
    return items;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFoodDatabase(params: {
  query: string;
  source?: "auto" | "usda" | "usda_branded" | "openfoodfacts";
  grams?: number;
  limit?: number;
}): Promise<FoodSearchResponse> {
  const query = params.query.trim();
  const source = params.source ?? "auto";
  const limit = Math.min(10, Math.max(1, params.limit ?? 5));
  const isBarcode = /^\d{8,14}$/.test(query);

  const runUsdaWhole = !isBarcode && (source === "auto" || source === "usda");
  const runUsdaBranded = !isBarcode && (source === "auto" || source === "usda_branded");
  const runOff = isBarcode || source === "auto" || source === "openfoodfacts";

  const sourcesQueried: string[] = [];
  const errors: string[] = [];

  const [usdaWholeItems, usdaBrandedItems, offItems] = await Promise.all([
    runUsdaWhole
      ? (() => {
          sourcesQueried.push("usda_fdc");
          return searchUsdaFdc(query, limit, ["Foundation", "SR Legacy", "Survey (FNDDS)"]).catch(
            (e) => {
              errors.push(e instanceof Error ? e.message : String(e));
              return [] as FoodSearchItem[];
            },
          );
        })()
      : Promise.resolve([] as FoodSearchItem[]),
    runUsdaBranded
      ? (() => {
          sourcesQueried.push("usda_branded");
          const brandedLimit = source === "usda_branded" ? limit : Math.min(3, limit);
          return searchUsdaFdc(query, brandedLimit, ["Branded"]).catch((e) => {
            errors.push(e instanceof Error ? e.message : String(e));
            return [] as FoodSearchItem[];
          });
        })()
      : Promise.resolve([] as FoodSearchItem[]),
    runOff
      ? (() => {
          sourcesQueried.push("open_food_facts");
          return searchOpenFoodFacts(query, limit).catch((e) => {
            errors.push(e instanceof Error ? e.message : String(e));
            return [] as FoodSearchItem[];
          });
        })()
      : Promise.resolve([] as FoodSearchItem[]),
  ]);

  const combined = [...usdaWholeItems, ...usdaBrandedItems, ...offItems].map((item) =>
    params.grams && params.grams > 0
      ? {
          ...item,
          scaled: {
            grams: params.grams,
            macros: scaleMacros(item.per100g, params.grams),
          },
        }
      : item,
  );

  return {
    query,
    grams: params.grams ?? null,
    results: combined,
    sourcesQueried,
    errors,
  };
}
