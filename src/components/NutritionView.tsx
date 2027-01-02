"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_TOOLTIP, CHART_TOOLTIP_BAR } from "@/components/chart-theme";
import {
  Camera,
  Flame,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { CardTitle } from "@/components/CardTitle";
import { DayCalendarPicker, type DayScoreDot } from "@/components/DayCalendarPicker";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { aggregateDailyNutrition, mean, round1 } from "@/lib/analytics";
import { computeAdaptiveTdee } from "@/lib/ml-engine";
import { computeDailyNutritionQuality } from "@/lib/nutrition-quality";
import type { FoodSearchItem } from "@/lib/integrations/food-database";
import type { DailyVital, FoodLog, MealType, UserProfile } from "@/types/health";

interface NutritionTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const DEFAULT_TARGETS: NutritionTargets = {
  calories: 2200,
  proteinG: 165,
  carbsG: 248,
  fatG: 61,
};

function NutritionQualityGauge({
  score,
  tier,
  avg21d,
}: {
  score: number | null;
  tier: "optimal" | "fair" | "low" | "none";
  avg21d: number | null;
}) {
  const ticks = 48;
  const filledTicks = score !== null ? Math.round((score / 100) * ticks) : 0;
  const tierLabel =
    tier === "optimal"
      ? "Optimal"
      : tier === "fair"
        ? "Fair"
        : tier === "low"
          ? "Low"
          : "No meals";
  const accent =
    tier === "optimal"
      ? "var(--quality-high)"
      : tier === "fair"
        ? "var(--quality-mid)"
        : tier === "low"
          ? "var(--quality-low)"
          : "var(--ink-muted)";

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative h-40 w-40">
        <svg viewBox="0 0 160 160" className="h-full w-full" aria-hidden="true">
          {Array.from({ length: ticks }).map((_, i) => {
            // Sweep from 135 deg to 405 deg (270 deg arc)
            const angleDeg = 135 + (i / (ticks - 1)) * 270;
            const rad = (angleDeg * Math.PI) / 180;
            // Fixed precision keeps server and browser markup identical.
            const r1 = 62;
            const r2 = 72;
            const x1 = (80 + r1 * Math.cos(rad)).toFixed(2);
            const y1 = (80 + r1 * Math.sin(rad)).toFixed(2);
            const x2 = (80 + r2 * Math.cos(rad)).toFixed(2);
            const y2 = (80 + r2 * Math.sin(rad)).toFixed(2);
            const active = i < filledTicks;
            const tickColor =
              i < ticks * 0.34 ? "var(--quality-low)" : i < ticks * 0.67 ? "var(--quality-mid)" : "var(--quality-high)";
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={active ? tickColor : "var(--border-strong)"}
                strokeOpacity={active ? 0.95 : 0.3}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="kpi tabular-nums">
            {score ?? "—"}
          </span>
          <span className="mt-1 text-[12px] font-medium" style={{ color: accent }}>
            {tierLabel}
          </span>
          {avg21d !== null && (
            <span className="meta mt-1 tabular-nums">
              21d avg {avg21d}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function MacroDotMatrix({
  label,
  valueG,
  targetG,
  pctOfCalories,
  mode,
  color,
}: {
  label: string;
  valueG: number;
  targetG: number;
  pctOfCalories: number;
  mode: "g" | "%";
  color: string;
}) {
  const totalDots = 50; // 10 cols x 5 rows
  const fillRatio = Math.min(1, valueG / Math.max(1, targetG));
  const filledCount = Math.round(fillRatio * totalDots);
  const remaining = Math.round(targetG - valueG);

  return (
    <div className="space-y-2">
      {/* Fill bottom-to-top dot matrix */}
      <div className="grid grid-cols-10 gap-0.5 sm:gap-1" aria-hidden="true">
        {Array.from({ length: totalDots }).map((_, idx) => {
          const rowFromTop = Math.floor(idx / 10);
          const col = idx % 10;
          const rowFromBottom = 4 - rowFromTop;
          const dotRank = rowFromBottom * 10 + col;
          const lit = dotRank < filledCount;
          return (
            <span
              key={idx}
              className="aspect-square w-full rounded-full transition-opacity"
              style={{
                backgroundColor: lit ? color : "var(--bg-elevated)",
              }}
            />
          );
        })}
      </div>

      <div className="tabular-nums">
        <div className="text-[15px] font-medium leading-tight text-[var(--ink-primary)] sm:text-[16px]">
          {mode === "g" ? `${round1(valueG)}g` : `${pctOfCalories}%`}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-1 text-[11px]">
          <span style={{ color }}>{label}</span>
          <span className="text-[var(--ink-muted)]">
            {remaining >= 0 ? `${remaining}g left` : `+${Math.abs(remaining)}g`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function NutritionView({
  initialLogs,
  initialProfile,
  initialVitals = [],
}: {
  initialLogs: FoodLog[];
  initialProfile: UserProfile;
  initialVitals?: DailyVital[];
}) {
  const [logs, setLogs] = useState<FoodLog[]>(initialLogs);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [macroUnitMode, setMacroUnitMode] = useState<"g" | "%">("g");
  const [chartTab, setChartTab] = useState<"quality" | "calories" | "net_energy">("quality");

  const todayKey = new Date().toISOString().slice(0, 10);
  const allLogDates = useMemo(() => {
    const set = new Set<string>([todayKey]);
    for (const l of logs) set.add(l.date);
    return [...set].sort();
  }, [logs, todayKey]);
  const latestDate = allLogDates[allLogDates.length - 1] ?? todayKey;
  const earliestDate = allLogDates[0] ?? todayKey;
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  const adaptiveTdee = useMemo(
    () => computeAdaptiveTdee(initialVitals, logs, initialProfile),
    [initialVitals, logs, initialProfile],
  );

  const profileTargets: NutritionTargets = {
    calories: initialProfile.calorieTarget ?? DEFAULT_TARGETS.calories,
    proteinG: initialProfile.proteinTargetG ?? DEFAULT_TARGETS.proteinG,
    carbsG: initialProfile.carbsTargetG ?? DEFAULT_TARGETS.carbsG,
    fatG: initialProfile.fatTargetG ?? DEFAULT_TARGETS.fatG,
  };

  const [targets, setTargets] = useState<NutritionTargets>(profileTargets);
  const [editingTargets, setEditingTargets] = useState(false);
  const [draftTargets, setDraftTargets] = useState<NutritionTargets>(profileTargets);

  useEffect(() => {
    const next: NutritionTargets = {
      calories: initialProfile.calorieTarget ?? DEFAULT_TARGETS.calories,
      proteinG: initialProfile.proteinTargetG ?? DEFAULT_TARGETS.proteinG,
      carbsG: initialProfile.carbsTargetG ?? DEFAULT_TARGETS.carbsG,
      fatG: initialProfile.fatTargetG ?? DEFAULT_TARGETS.fatG,
    };
    setTargets(next);
    setDraftTargets(next);
  }, [initialProfile]);

  async function saveTargetsToProfile(cleaned: NutritionTargets) {
    setTargets(cleaned);
    setDraftTargets(cleaned);
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calorieTarget: cleaned.calories,
          proteinTargetG: cleaned.proteinG,
          carbsTargetG: cleaned.carbsG,
          fatTargetG: cleaned.fatG,
        }),
      });
    } catch {
      // ignore
    }
  }

  async function handleSaveTargets(e: React.FormEvent) {
    e.preventDefault();
    const cleaned: NutritionTargets = {
      calories: Math.max(800, Math.round(Number(draftTargets.calories) || DEFAULT_TARGETS.calories)),
      proteinG: Math.max(20, Math.round(Number(draftTargets.proteinG) || DEFAULT_TARGETS.proteinG)),
      carbsG: Math.max(0, Math.round(Number(draftTargets.carbsG) || DEFAULT_TARGETS.carbsG)),
      fatG: Math.max(15, Math.round(Number(draftTargets.fatG) || DEFAULT_TARGETS.fatG)),
    };
    setEditingTargets(false);
    await saveTargetsToProfile(cleaned);
  }

  const [description, setDescription] = useState("");
  const [mealType, setMealType] = useState<MealType>("lunch");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  const [fiberG, setFiberG] = useState<number | null>(null);
  const [activeFoodPer100g, setActiveFoodPer100g] = useState<FoodSearchItem["per100g"] | null>(null);

  const [foodQuery, setFoodQuery] = useState("");
  const [foodGrams, setFoodGrams] = useState("100");
  const [searchingFood, setSearchingFood] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [foodResults, setFoodResults] = useState<FoodSearchItem[]>([]);
  const [aiEstimating, setAiEstimating] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  async function resizeImageToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Failed to read photo"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image"));
        img.onload = () => {
          const maxDim = 1024;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return reject(new Error("Canvas unavailable"));
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setPhotoPreview(dataUrl);
      await handleAiEstimate(dataUrl);
    } catch (err) {
      setScanStatus(err instanceof Error ? err.message : "Could not process photo");
    }
  }

  async function handleAiEstimate(overridePhoto?: string | null) {
    const photo = overridePhoto !== undefined ? overridePhoto : photoPreview;
    const promptText = description.trim() || foodQuery.trim();
    if (!photo && !promptText) {
      setScanStatus("Describe your meal or attach a photo first");
      return;
    }
    setAiEstimating(true);
    setScanStatus(photo ? "Analyzing meal photo…" : "Estimating macros with AI…");
    try {
      const res = await fetch("/api/food/ai-estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: promptText || undefined,
          imageBase64: photo || undefined,
          mimeType: "image/jpeg",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        estimate?: {
          description: string;
          mealType: MealType;
          calories: number;
          proteinG: number;
          carbsG: number;
          fatG: number;
          fiberG: number | null;
          confidence: string;
        };
      };
      if (!res.ok || !data.estimate) {
        setScanStatus(data.error ?? "AI estimation failed");
        return;
      }
      const est = data.estimate;
      setActiveFoodPer100g(null);
      setDescription(est.description);
      setMealType(est.mealType);
      setCalories(String(est.calories));
      setProteinG(String(est.proteinG));
      setCarbsG(String(est.carbsG));
      setFatG(String(est.fatG));
      setFiberG(est.fiberG);
      setFoodQuery("");
      setFoodResults([]);
      setScanStatus(`AI estimated (${est.confidence} confidence) — review & tap Log meal`);
    } catch {
      setScanStatus("Network error during AI estimation");
    } finally {
      setAiEstimating(false);
    }
  }

  function applyFoodSelection(item: FoodSearchItem, gramsOverride?: number) {
    const g = gramsOverride ?? (Number(foodGrams) || 100);
    const factor = g / 100;
    const base = item.per100g;
    setActiveFoodPer100g(base);
    setDescription(`${item.name}${item.brand ? ` (${item.brand})` : ""}`);
    setCalories(String(Math.round(base.calories * factor)));
    setProteinG(String(round1(base.proteinG * factor)));
    setCarbsG(String(round1(base.carbsG * factor)));
    setFatG(String(round1(base.fatG * factor)));
    setFiberG(base.fiberG !== null ? round1(base.fiberG * factor) : null);
    setFoodResults([]);
    setFoodQuery("");
  }

  function handleGramsChange(nextGramsStr: string) {
    setFoodGrams(nextGramsStr);
    const g = Number(nextGramsStr);
    if (activeFoodPer100g && Number.isFinite(g) && g > 0) {
      const factor = g / 100;
      setCalories(String(Math.round(activeFoodPer100g.calories * factor)));
      setProteinG(String(round1(activeFoodPer100g.proteinG * factor)));
      setCarbsG(String(round1(activeFoodPer100g.carbsG * factor)));
      setFatG(String(round1(activeFoodPer100g.fatG * factor)));
      setFiberG(
        activeFoodPer100g.fiberG !== null ? round1(activeFoodPer100g.fiberG * factor) : null,
      );
    }
  }

  async function handleSearchFood(overrideQuery?: string) {
    const q = (overrideQuery ?? foodQuery).trim();
    if (!q) return;
    setSearchingFood(true);
    setScanStatus(null);
    try {
      const g = Math.max(1, Number(foodGrams) || 100);
      const isBarcode = /^\d{8,14}$/.test(q);
      const params = new URLSearchParams({ grams: String(g) });
      if (isBarcode) params.set("barcode", q);
      else params.set("q", q);
      const res = await fetch(`/api/food/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { results?: FoodSearchItem[] };
        const items = data.results ?? [];
        if (isBarcode && items.length === 1) {
          const item = items[0];
          const detectedGrams =
            item.servingGrams && item.servingGrams > 0 && g === 100
              ? item.servingGrams
              : g;
          setFoodGrams(String(detectedGrams));
          applyFoodSelection(item, detectedGrams);
          setScanStatus(
            `Scanned ${item.name} (${detectedGrams}g) — adjust grams to rescale`,
          );
        } else if (isBarcode && items.length === 0) {
          setFoodResults([]);
          setScanStatus(`No product found for barcode ${q}`);
        } else {
          setFoodResults(items);
        }
      }
    } finally {
      setSearchingFood(false);
    }
  }

  // Group logs by date and compute quality + net energy series
  const logsByDate = useMemo(() => {
    const map = new Map<string, FoodLog[]>();
    for (const l of logs) {
      const arr = map.get(l.date) ?? [];
      arr.push(l);
      map.set(l.date, arr);
    }
    return map;
  }, [logs]);

  const daily = useMemo(() => {
    const agg = aggregateDailyNutrition(logs).slice(-21);
    return agg.map((d) => {
      const q = computeDailyNutritionQuality(d.date, logsByDate.get(d.date) ?? []);
      return {
        ...d,
        qualityScore: q.score,
        netEnergy: d.calories - adaptiveTdee.estimatedTdee,
      };
    });
  }, [logs, logsByDate, adaptiveTdee.estimatedTdee]);

  const dayDots = useMemo(() => {
    const map = new Map<string, DayScoreDot>();
    for (const [date, dayLogs] of logsByDate.entries()) {
      const q = computeDailyNutritionQuality(date, dayLogs);
      map.set(date, { recoveryPct: q.score, hasData: true });
    }
    return map;
  }, [logsByDate]);

  const selectedDayLogs = useMemo(
    () => logsByDate.get(selectedDate) ?? [],
    [logsByDate, selectedDate],
  );

  const selectedQuality = useMemo(
    () => computeDailyNutritionQuality(selectedDate, selectedDayLogs),
    [selectedDate, selectedDayLogs],
  );

  const selectedTotals = useMemo(() => {
    const cals = selectedDayLogs.reduce((s, l) => s + l.calories, 0);
    const p = round1(selectedDayLogs.reduce((s, l) => s + l.proteinG, 0));
    const c = round1(selectedDayLogs.reduce((s, l) => s + l.carbsG, 0));
    const f = round1(selectedDayLogs.reduce((s, l) => s + l.fatG, 0));
    const fiber = round1(selectedDayLogs.reduce((s, l) => s + (l.fiberG ?? 0), 0));
    const macroKcal = Math.max(1, p * 4 + c * 4 + f * 9);
    const latestWt =
      [...initialVitals].reverse().find((v) => v.weightKg != null && v.weightKg > 0)?.weightKg ?? null;
    const proteinPerKg = latestWt && latestWt > 0 ? round1(p / latestWt) : null;
    return {
      calories: cals,
      protein: p,
      carbs: c,
      fat: f,
      fiber,
      proteinPerKg,
      proteinPct: cals > 0 ? Math.round(((p * 4) / macroKcal) * 100) : 0,
      carbsPct: cals > 0 ? Math.round(((c * 4) / macroKcal) * 100) : 0,
      fatPct: cals > 0 ? Math.round(((f * 9) / macroKcal) * 100) : 0,
    };
  }, [selectedDayLogs, initialVitals]);

  const avg21dQuality = useMemo(() => {
    const scores = daily
      .map((d) => d.qualityScore)
      .filter((s): s is number => s !== null);
    const m = mean(scores);
    return m !== null ? Math.round(m) : null;
  }, [daily]);

  const netEnergyToday = selectedTotals.calories - adaptiveTdee.estimatedTdee;
  const netEnergyMarkerPct = Math.max(
    3,
    Math.min(97, ((netEnergyToday + 1200) / 2400) * 100),
  );

  const positiveContributors = selectedQuality.contributors.filter(
    (c) => c.impact === "positive",
  );
  const negativeContributors = selectedQuality.contributors.filter(
    (c) => c.impact === "negative",
  );

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/food", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          mealType,
          description: description.trim(),
          calories: Number(calories) || 0,
          proteinG: Number(proteinG) || 0,
          carbsG: Number(carbsG) || 0,
          fatG: Number(fatG) || 0,
          fiberG,
          source: "ui",
        }),
      });
      if (res.ok) {
        const created = (await res.json()) as FoodLog;
        setLogs((prev) => [created, ...prev]);
        setDescription("");
        setCalories("");
        setProteinG("");
        setCarbsG("");
        setFatG("");
        setFiberG(null);
        setActiveFoodPer100g(null);
        setPhotoPreview(null);
        setScanStatus(null);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/food?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setLogs((prev) => prev.filter((l) => l.id !== id));
      setConfirmDeleteId(null);
    }
  }

  const calLeft = targets.calories - selectedTotals.calories;

  return (
    <div className="space-y-4">
      <PageHeader title="Nutrition">
          <DayCalendarPicker
            selectedDate={selectedDate}
            latestDate={latestDate}
            earliestDate={earliestDate}
            onSelectDate={setSelectedDate}
            dayDots={dayDots}
          />

          <button
            type="button"
            onClick={() => {
              setDraftTargets(targets);
              setEditingTargets((v) => !v);
            }}
            aria-expanded={editingTargets}
            className="btn-tactile btn btn-secondary"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
            {editingTargets ? "Close targets" : "Targets"}
          </button>
      </PageHeader>

      {editingTargets && (
        <form
          onSubmit={handleSaveTargets}
          className="glass-card p-4 sm:p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Daily targets</CardTitle>
            <button
              type="button"
              onClick={() => {
                const kcal = Math.max(800, Math.round(Number(draftTargets.calories) || 2200));
                const proteinGVal = Math.round((kcal * 0.3) / 4);
                const fatGVal = Math.round((kcal * 0.25) / 9);
                const carbsGVal = Math.round(
                  Math.max(0, kcal - proteinGVal * 4 - fatGVal * 9) / 4,
                );
                setDraftTargets({
                  calories: kcal,
                  proteinG: proteinGVal,
                  carbsG: carbsGVal,
                  fatG: fatGVal,
                });
              }}
              className="btn-tactile btn btn-secondary btn-sm"
            >
              Balance macros to calories
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <label className="field-label">
              <span>Calories (kcal)</span>
              <input
                type="number"
                inputMode="numeric"
                value={draftTargets.calories}
                onChange={(e) =>
                  setDraftTargets((t) => ({ ...t, calories: Number(e.target.value) }))
                }
                className="field mt-2 tabular-nums"
              />
            </label>
            <label className="field-label">
              <span>Protein (g)</span>
              <input
                type="number"
                inputMode="numeric"
                value={draftTargets.proteinG}
                onChange={(e) =>
                  setDraftTargets((t) => ({ ...t, proteinG: Number(e.target.value) }))
                }
                className="field mt-2 tabular-nums"
              />
            </label>
            <label className="field-label">
              <span>Carbs (g)</span>
              <input
                type="number"
                inputMode="numeric"
                value={draftTargets.carbsG}
                onChange={(e) =>
                  setDraftTargets((t) => ({ ...t, carbsG: Number(e.target.value) }))
                }
                className="field mt-2 tabular-nums"
              />
            </label>
            <label className="field-label">
              <span>Fat (g)</span>
              <input
                type="number"
                inputMode="numeric"
                value={draftTargets.fatG}
                onChange={(e) =>
                  setDraftTargets((t) => ({ ...t, fatG: Number(e.target.value) }))
                }
                className="field mt-2 tabular-nums"
              />
            </label>
            <div className="col-span-2 flex items-end sm:col-span-1">
              <button
                type="submit"
                className="btn-tactile btn btn-primary w-full"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Hero Row: Nutrition Quality Gauge + Net Energy Balance + Macro Dot Matrix */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
        {/* 1. Food Quality Radial Gauge (AHEI-2010) */}
        <div
          className="glass-card anchor-card flex flex-col justify-between p-4 sm:p-5 md:col-span-1 lg:col-span-4"
          style={{ "--sheen": "var(--solar)" } as CSSProperties}
        >
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">Food quality (AHEI)</CardTitle>
            <span className="badge tabular-nums">
              {selectedDate.slice(5)}
            </span>
          </div>

          <div className="my-2">
            <NutritionQualityGauge
              score={selectedQuality.score}
              tier={selectedQuality.tier}
              avg21d={avg21dQuality}
            />
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-[12px] tabular-nums">
            <span className="text-[var(--data-positive)]">+{selectedQuality.positivePoints} positive</span>
            <span className="text-[var(--accent-danger)]">
              {selectedQuality.negativePoints} negative
            </span>
          </div>
        </div>

        {/* 2. Macro Dot Matrix + Calories Goal */}
        <div className="glass-card flex flex-col justify-between p-4 sm:p-5 md:col-span-2 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle pip="var(--cobalt)">Macros &amp; calories</CardTitle>
              <div className="mt-0.5 text-[12px] tabular-nums text-[var(--ink-muted)]">
                {selectedTotals.calories.toLocaleString("en-US")} / {targets.calories.toLocaleString("en-US")} kcal
                {" · "}
                {calLeft >= 0
                  ? `${calLeft.toLocaleString("en-US")} left`
                  : `+${Math.abs(calLeft).toLocaleString("en-US")} over`}
              </div>
            </div>

            <SegmentedControl
              label="Macro units"
              options={[
                { key: "g", label: "g" },
                { key: "%", label: "%" },
              ]}
              value={macroUnitMode}
              onChange={setMacroUnitMode}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 sm:gap-4">
            <MacroDotMatrix
              label="Fat"
              valueG={selectedTotals.fat}
              targetG={targets.fatG}
              pctOfCalories={selectedTotals.fatPct}
              mode={macroUnitMode}
              color="var(--macro-fat)"
            />
            <MacroDotMatrix
              label="Carbs"
              valueG={selectedTotals.carbs}
              targetG={targets.carbsG}
              pctOfCalories={selectedTotals.carbsPct}
              mode={macroUnitMode}
              color="var(--macro-carbs)"
            />
            <MacroDotMatrix
              label="Protein"
              valueG={selectedTotals.protein}
              targetG={targets.proteinG}
              pctOfCalories={selectedTotals.proteinPct}
              mode={macroUnitMode}
              color="var(--macro-protein)"
            />
          </div>
        </div>

        {/* 3. Net Energy Balance + Adaptive TDEE */}
        <div className="glass-card flex flex-col justify-between p-4 sm:p-5 md:col-span-1 lg:col-span-3">
          <div>
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--vermilion)">Net energy</CardTitle>
              <span className="badge tabular-nums">
                {adaptiveTdee.stage === "personalized"
                  ? "Personalized"
                  : `${adaptiveTdee.loggedDaysUsed}d`}
              </span>
            </div>

            <div className="kpi mt-3 tabular-nums">
              {netEnergyToday > 0 ? "+" : ""}
              {netEnergyToday.toLocaleString("en-US")}{" "}
              <span className="kpi-unit">kcal</span>
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px] tabular-nums">
              <span className="inline-flex items-center gap-1 text-[var(--data-burn)]">
                <Flame className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">Burned</span>
                {adaptiveTdee.estimatedTdee.toLocaleString("en-US")}
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--data-strain)]">
                <Utensils className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">Eaten</span>
                {selectedTotals.calories.toLocaleString("en-US")}
              </span>
            </div>

            {/* Warm-to-cool Net Energy bar (-1.2k -> 0 -> +1.2k) */}
            <div className="mt-4">
              <div className="relative h-2 w-full rounded-full bg-gradient-to-r from-[var(--energy-deficit)] via-[var(--energy-even)] via-50% to-[var(--energy-surplus)]">
                <span
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
                  style={{ left: `${netEnergyMarkerPct}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
                <span>−1.2k</span>
                <span>0</span>
                <span>+1.2k</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <span className="meta tabular-nums">
              {adaptiveTdee.weightTrendKgPerWeek !== null
                ? `${adaptiveTdee.weightTrendKgPerWeek > 0 ? "+" : ""}${adaptiveTdee.weightTrendKgPerWeek} kg/wk`
                : "Adaptive TDEE"}
            </span>
            <button
              type="button"
              onClick={() => {
                const kcal = adaptiveTdee.estimatedTdee;
                const p = Math.round((kcal * 0.3) / 4);
                const f = Math.round((kcal * 0.25) / 9);
                const c = Math.round(Math.max(0, kcal - p * 4 - f * 9) / 4);
                void saveTargetsToProfile({ calories: kcal, proteinG: p, carbsG: c, fatG: f });
              }}
              className="btn-tactile btn btn-secondary btn-sm"
            >
              Use TDEE
            </button>
          </div>
        </div>
      </section>

      {/* Trends Chart (Nutrition Score | Calories | Net Energy) + Log Meal */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-card p-4 sm:p-5 lg:col-span-7 xl:col-span-8">
          <div className="mb-4 space-y-3">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--solar)">Trends</CardTitle>
              <span className="badge tabular-nums">
                {chartTab === "quality"
                  ? `Avg ${avg21dQuality ?? "—"} / 100`
                  : chartTab === "calories"
                    ? `Target ${targets.calories.toLocaleString("en-US")} kcal`
                    : `TDEE ${adaptiveTdee.estimatedTdee.toLocaleString("en-US")} kcal`}
              </span>
            </div>
            <SegmentedControl
              label="Trend metric"
              options={[
                { key: "quality", label: "Nutrition score" },
                { key: "calories", label: "Calories" },
                { key: "net_energy", label: "Net energy" },
              ]}
              value={chartTab}
              onChange={setChartTab}
            />
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartTab === "quality" ? (
                <LineChart accessibilityLayer data={daily} margin={{ top: 8, right: 10, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border-line)" }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 34, 67, 100]}
                    tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  {avg21dQuality !== null && (
                    <ReferenceLine
                      y={avg21dQuality}
                      stroke="var(--quality-high)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                  )}
                  <Tooltip
                    {...CHART_TOOLTIP}
                  />
                  <Line
                    type="monotone"
                    dataKey="qualityScore"
                    name="Nutrition Score"
                    stroke="var(--quality-high)"
                    strokeWidth={2.2}
                    connectNulls
                    isAnimationActive={false}
                    dot={{ r: 3.5, fill: "var(--bg-surface)", stroke: "var(--quality-high)", strokeWidth: 2 }}
                  />
                </LineChart>
              ) : (
                <BarChart accessibilityLayer data={daily} margin={{ top: 8, right: 10, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border-line)" }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis
                    tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                    tickFormatter={(v: number) =>
                      Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)
                    }
                  />
                  <ReferenceLine
                    y={chartTab === "calories" ? targets.calories : 0}
                    stroke="var(--accent-olive)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                  <Tooltip
                    {...CHART_TOOLTIP_BAR}
                  />
                  <Bar
                    dataKey={chartTab === "calories" ? "calories" : "netEnergy"}
                    name={chartTab === "calories" ? "Calories" : "Net energy"}
                    fill="var(--chart-neutral)"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  >
                    {daily.map((d) => (
                      <Cell
                        key={d.date}
                        fill={d.date === selectedDate ? "var(--today)" : "var(--chart-neutral)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Log meal + USDA/OFF Search + Camera Barcode Scanner */}
        <form
          onSubmit={handleAdd}
          className="glass-card p-4 sm:p-5 lg:col-span-5 xl:col-span-4"
        >
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--cobalt)">Log meal</CardTitle>
            <span className="badge tabular-nums">
              {selectedDate}
            </span>
          </div>

          <div className="mt-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap lg:flex-wrap xl:flex-nowrap">
              <input
                type="text"
                enterKeyHint="search"
                placeholder="Search food or barcode…"
                aria-label="Search food or barcode"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSearchFood();
                  }
                }}
                className="field basis-full sm:flex-1 sm:basis-32 lg:basis-full xl:basis-32"
              />
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={foodGrams}
                onChange={(e) => handleGramsChange(e.target.value)}
                aria-label="Serving grams"
                className="field w-16 flex-1 px-1 text-center tabular-nums sm:flex-none lg:flex-1 xl:flex-none"
              />
              <button
                type="button"
                onClick={() => void handleSearchFood()}
                disabled={searchingFood}
                aria-busy={searchingFood}
                aria-label="Search food"
                className="btn-tactile btn-icon btn-secondary shrink-0"
              >
                <Search className="h-4 w-4" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="Scan barcode with camera"
                title="Scan barcode"
                className="btn-tactile btn-icon btn-secondary shrink-0"
              >
                <ScanBarcode className="h-4 w-4" strokeWidth={1.7} />
              </button>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={aiEstimating}
                aria-label="Analyze meal photo with AI"
                title="Snap or upload meal photo (AI)"
                className="btn-tactile btn-icon btn-secondary shrink-0"
              >
                {aiEstimating ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.7} />
                ) : (
                  <Camera className="h-4 w-4" strokeWidth={1.7} />
                )}
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelected}
                className="hidden"
              />
            </div>

            {photoPreview && (
              <div className="inset mt-2 flex items-center justify-between gap-2 p-2">
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoPreview}
                    alt="Meal preview"
                    className="h-9 w-9 rounded-[6px] object-cover"
                  />
                  <span>
                    Photo attached
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoPreview(null)}
                  aria-label="Remove meal photo"
                  className="btn-tactile btn-icon"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {scanStatus && (
              <div role="status" className="mt-2 text-[12px] text-[var(--ink-secondary)]">
                {scanStatus}
              </div>
            )}

            {foodResults.length > 0 && (
              <div className="mt-2 max-h-44 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {foodResults.map((item, idx) => {
                  const m = item.scaled?.macros ?? item.per100g;
                  const g = item.scaled?.grams ?? (Number(foodGrams) || 100);
                  return (
                    <button
                      key={`${item.name}-${idx}`}
                      type="button"
                      onClick={() => applyFoodSelection(item, g)}
                      className="row-hover flex min-h-11 w-full items-center justify-between gap-2 px-2 py-2 text-left text-[12px]"
                    >
                      <span className="truncate text-[var(--ink-primary)]">
                        {item.name}
                        {item.brand ? (
                          <span className="text-[var(--ink-muted)]"> · {item.brand}</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
                        {Math.round(m.calories)} kcal · {Math.round(m.proteinG)}P
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex gap-2">
              <input
                id="food-desc"
                aria-label="Meal description"
                type="text"
                required
                placeholder="Describe meal (e.g. 200g salmon, rice, broccoli)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="field flex-1"
              />
              <button
                type="button"
                onClick={() => void handleAiEstimate()}
                disabled={aiEstimating || (!description.trim() && !foodQuery.trim() && !photoPreview)}
                title="Estimate kcal & macros from text or photo with AI"
                className="btn-tactile btn btn-secondary shrink-0"
              >
                {aiEstimating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[var(--today)]" strokeWidth={1.7} />
                )}
                <span>AI</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <select
                aria-label="Meal type"
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="field"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </select>

              <input
                type="number"
                inputMode="numeric"
                placeholder="kcal"
                aria-label="Calories (kcal)"
                required
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className="field tabular-nums"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <input
                type="number"
                inputMode="decimal"
                placeholder="Protein g"
                aria-label="Protein (g)"
                value={proteinG}
                onChange={(e) => setProteinG(e.target.value)}
                className="field tabular-nums"
              />
              <input
                type="number"
                inputMode="decimal"
                placeholder="Carbs g"
                aria-label="Carbs (g)"
                value={carbsG}
                onChange={(e) => setCarbsG(e.target.value)}
                className="field tabular-nums"
              />
              <input
                type="number"
                inputMode="decimal"
                placeholder="Fat g"
                aria-label="Fat (g)"
                value={fatG}
                onChange={(e) => setFatG(e.target.value)}
                className="field tabular-nums"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className="btn-tactile btn btn-primary w-full"
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />
              {submitting ? "Logging…" : "Log meal"}
            </button>
          </div>
        </form>
      </section>

      {/* Food Quality Contributors (AHEI-2010) + Day Meal Log */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--solar)">Food quality contributors</CardTitle>
            {selectedQuality.score !== null && (
              <span className="badge tabular-nums">{selectedQuality.score} / 100</span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <h3 className="card-label">Positive impact</h3>
              <div className="mt-1 divide-y divide-[var(--border-subtle)]">
              {positiveContributors.map((c) => {
                const fillPct = (c.points / c.maxPoints) * 100;
                return (
                  <div
                    key={c.key}
                    className="py-3"
                  >
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--ink-primary)]">{c.label}</span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: c.points > 0 ? "var(--data-positive)" : "var(--ink-muted)" }}
                      >
                        {c.points > 0 ? `+${c.points}` : `0 / +${c.maxPoints}`}
                      </span>
                    </div>
                    <div className="meter mt-2">
                      <div
                        className="bg-[var(--data-positive)]"
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              </div>
            </div>

            <div>
              <h3 className="card-label">Negative impact</h3>
              <div className="mt-1 divide-y divide-[var(--border-subtle)]">
              {negativeContributors.map((c) => {
                const fillPct = (Math.abs(c.points) / c.maxPoints) * 100;
                return (
                  <div
                    key={c.key}
                    className="py-3"
                  >
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--ink-primary)]">{c.label}</span>
                      <span
                        className="font-medium tabular-nums"
                        style={{
                          color: c.points < 0 ? "var(--accent-danger)" : "var(--ink-muted)",
                        }}
                      >
                        {c.points < 0 ? `${c.points}` : `0 / −${c.maxPoints}`}
                      </span>
                    </div>
                    <div className="meter mt-2">
                      <div
                        className="bg-[var(--accent-danger)]"
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        </div>

        {/* Logged Meals for Selected Date */}
        <div className="glass-card p-4 sm:p-5">
          <div className="flex min-h-6 items-center justify-between gap-2">
            <CardTitle pip="var(--vermilion)">Meals · {selectedDate}</CardTitle>
            <span className="badge tabular-nums">
              {selectedDayLogs.length} {selectedDayLogs.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          {selectedDayLogs.length === 0 ? (
            <p className="empty-state">No meals logged for this day.</p>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {selectedDayLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 py-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--ink-primary)]">
                      {log.description}
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
                      <span className="capitalize">{log.mealType}</span> · {log.calories} kcal ·{" "}
                      {log.proteinG}P · {log.carbsG}C · {log.fatG}F
                      {log.source === "mcp" ? " · MCP" : ""}
                    </div>
                  </div>

                  {confirmDeleteId === log.id ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDelete(log.id)}
                        className="btn-tactile btn btn-danger btn-sm"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="btn-tactile btn btn-ghost btn-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(log.id)}
                      aria-label={`Delete ${log.description}`}
                      className="btn-tactile btn-icon shrink-0 hover:text-[var(--accent-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          setFoodQuery(code);
          void handleSearchFood(code);
        }}
      />
    </div>
  );
}
