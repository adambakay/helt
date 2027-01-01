import type { FoodLog } from "@/types/health";

export interface QualityContributor {
  key: string;
  label: string;
  impact: "positive" | "negative";
  maxPoints: number;
  points: number; // + for positive, - for negative
  matchedMeals: string[];
}

export interface DailyNutritionQuality {
  date: string;
  score: number | null; // 0-100 (null if no meals logged)
  tier: "optimal" | "fair" | "low" | "none";
  positivePoints: number;
  negativePoints: number;
  contributors: QualityContributor[];
}

interface QualityRule {
  key: string;
  label: string;
  impact: "positive" | "negative";
  maxPoints: number;
  keywords: RegExp;
}

/**
 * Transparent food quality rules informed by the Harvard Alternate Healthy Eating Index
 * (AHEI-2010; Chiuve et al., J Nutr 2012) and WHO/USDA dietary quality guidelines.
 */
const QUALITY_RULES: QualityRule[] = [
  {
    key: "vegetables",
    label: "Vegetables",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(broccoli|spinach|kale|salad|lettuce|arugula|rocket|pepper|bell pepper|carrot|tomato|cucumber|zucchini|courgette|cauliflower|cabbage|asparagus|mushroom|onion|garlic|greens|veggie|vegetable|celery|brussels|eggplant|aubergine|green bean|peas|bok choy|radish|beet)\b/i,
  },
  {
    key: "whole_grains",
    label: "Whole grains & fiber",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(oats|oatmeal|porridge|quinoa|brown rice|wild rice|whole wheat|wholegrain|whole grain|sourdough|barley|rye|buckwheat|farro|bulgur|millet|bran|wholemeal)\b/i,
  },
  {
    key: "healthy_oils",
    label: "Healthy oils",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(olive oil|extra virgin|avocado|guacamole|olives|tahini|flax oil|walnut oil|pesto)\b/i,
  },
  {
    key: "fruit",
    label: "Fruit",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(apple|banana|berr(y|ies)|blueberr|strawberr|raspberr|blackberr|orange|mandarin|clementine|mango|grape|kiwi|pear|peach|plum|watermelon|melon|pineapple|cherry|cherries|pomegranate|fig|grapefruit|fruit)\b/i,
  },
  {
    key: "nuts_legumes",
    label: "Nuts & legumes",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(almond|walnut|cashew|pistachio|pecan|hazelnut|macadamia|peanut|nut butter|lentil|chickpea|hummus|black bean|kidney bean|pinto bean|edamame|tofu|tempeh|legume|beans|chia|pumpkin seed|sunflower seed|hemp seed)\b/i,
  },
  {
    key: "omega_3",
    label: "Omega-3s",
    impact: "positive",
    maxPoints: 10,
    keywords:
      /\b(salmon|mackerel|sardine|trout|herring|anchov|tuna|sea bass|cod|fish oil|omega[- ]?3|chia|flax|walnut)\b/i,
  },
  {
    key: "red_meat",
    label: "Red meat",
    impact: "negative",
    maxPoints: 5,
    keywords: /\b(beef|steak|ribeye|sirloin|brisket|pork|lamb|veal|ribs|ground beef|mince)\b/i,
  },
  {
    key: "processed_meat",
    label: "Processed meat",
    impact: "negative",
    maxPoints: 10,
    keywords:
      /\b(bacon|sausage|salami|hot dog|hotdog|pepperoni|prosciutto|chorizo|deli meat|ham|bologna|pastrami|frankfurter)\b/i,
  },
  {
    key: "alcohol",
    label: "Alcohol",
    impact: "negative",
    maxPoints: 10,
    keywords:
      /\b(beer|ipa|lager|wine|prosecco|champagne|vodka|whiskey|whisky|bourbon|gin|rum|tequila|cocktail|margarita|negroni|spritz|cider|alcohol)\b/i,
  },
  {
    key: "excess_sugar",
    label: "Excess sugar",
    impact: "negative",
    maxPoints: 10,
    keywords:
      /\b(soda|cola|coke|pepsi|fanta|sprite|candy|sweets|cake|cookie|biscuit|pastry|donut|doughnut|croissant|ice cream|gelato|brownie|muffin|milkshake|syrup|chocolate bar|energy drink|frappuccino|haribo)\b/i,
  },
  {
    key: "ultra_processed",
    label: "Ultra-processed",
    impact: "negative",
    maxPoints: 5,
    keywords:
      /\b(chips|crisps|fries|french fries|fast food|mcdonald|burger king|kfc|nuggets|deep fried|instant noodle|ramen cup|doritos|pringles|frozen pizza)\b/i,
  },
];

export function computeDailyNutritionQuality(
  date: string,
  dayLogs: FoodLog[],
): DailyNutritionQuality {
  if (dayLogs.length === 0) {
    return {
      date,
      score: null,
      tier: "none",
      positivePoints: 0,
      negativePoints: 0,
      contributors: QUALITY_RULES.map((r) => ({
        key: r.key,
        label: r.label,
        impact: r.impact,
        maxPoints: r.maxPoints,
        points: 0,
        matchedMeals: [],
      })),
    };
  }

  const totalFiber = dayLogs.reduce((s, l) => s + (l.fiberG ?? 0), 0);
  const totalCalories = dayLogs.reduce((s, l) => s + l.calories, 0);
  const totalProtein = dayLogs.reduce((s, l) => s + l.proteinG, 0);

  let positivePoints = 0;
  let negativePoints = 0;

  const contributors: QualityContributor[] = QUALITY_RULES.map((rule) => {
    const matched = dayLogs
      .filter((l) => rule.keywords.test(`${l.description} ${l.notes ?? ""}`))
      .map((l) => l.description);

    let pts = 0;
    if (rule.impact === "positive") {
      if (matched.length >= 2) pts = rule.maxPoints;
      else if (matched.length === 1) pts = Math.round(rule.maxPoints * 0.7);

      // Bonus: high daily fiber counts toward whole grains & fiber even if description is generic
      if (rule.key === "whole_grains" && totalFiber >= 25) {
        pts = Math.max(pts, rule.maxPoints);
      } else if (rule.key === "whole_grains" && totalFiber >= 15) {
        pts = Math.max(pts, Math.round(rule.maxPoints * 0.6));
      }
      positivePoints += pts;
    } else {
      if (matched.length >= 2) pts = -rule.maxPoints;
      else if (matched.length === 1) pts = -Math.round(rule.maxPoints * 0.7);
      negativePoints += pts;
    }

    return {
      key: rule.key,
      label: rule.label,
      impact: rule.impact,
      maxPoints: rule.maxPoints,
      points: pts,
      matchedMeals: matched,
    };
  });

  // Base 52 + positive food quality (up to +48 effective) + negative penalties + modest protein-density bonus
  const proteinRatio = totalCalories > 0 ? (totalProtein * 4) / totalCalories : 0;
  const proteinBonus = proteinRatio >= 0.25 ? 6 : proteinRatio >= 0.18 ? 3 : 0;

  const rawScore = 50 + positivePoints * 0.8 + negativePoints + proteinBonus;
  const score = Math.max(5, Math.min(100, Math.round(rawScore)));
  const tier: DailyNutritionQuality["tier"] =
    score >= 67 ? "optimal" : score >= 34 ? "fair" : "low";

  return {
    date,
    score,
    tier,
    positivePoints: Math.round(positivePoints),
    negativePoints: Math.round(negativePoints),
    contributors,
  };
}
