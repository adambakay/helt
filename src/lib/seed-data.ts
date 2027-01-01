import type { DailyVital, FoodLog, Workout, WorkoutExercise } from "@/types/health";

function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(base: Date, days: number): Date {
  const copy = new Date(base);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export interface SeedDataset {
  vitals: DailyVital[];
  workouts: Workout[];
  foodLogs: FoodLog[];
}

export function generateSeedDataset(days = 180, anchorDate = new Date()): SeedDataset {
  const rng = createRng(20261230);
  const end = new Date(
    Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth(), anchorDate.getUTCDate()),
  );
  const start = addDays(end, -(days - 1));

  const vitals: DailyVital[] = [];
  const workouts: Workout[] = [];
  const foodLogs: FoodLog[] = [];

  const illnessStart = Math.floor(days * 0.53);
  const travelStart = Math.floor(days * 0.79);

  for (let i = 0; i < days; i++) {
    const current = addDays(start, i);
    const date = formatDate(current);
    const dow = current.getUTCDay();
    const progress = i / Math.max(1, days - 1);

    const isIll = i >= illnessStart && i <= illnessStart + 6;
    const illFactor = isIll
      ? Math.sin(((i - illnessStart + 1) / 8) * Math.PI)
      : 0;
    const isTravel = i >= travelStart && i <= travelStart + 5;

    const baseHrv = 58 + progress * 11 + Math.sin(i / 14) * 2.5;
    const baseRhr = 56.5 - progress * 4.2 - Math.sin(i / 14) * 0.6;

    const weekendShift = dow === 0 || dow === 6 ? -2.2 : 0.5;
    const hrvNoise = (rng() - 0.5) * 11;
    const rhrNoise = (rng() - 0.5) * 2.6;

    const hrvRmssdMs = round1(
      Math.max(
        28,
        baseHrv + weekendShift + hrvNoise - illFactor * 18 - (isTravel ? 8 : 0),
      ),
    );
    const restingHrBpm = round1(
      Math.max(
        44,
        baseRhr - weekendShift * 0.35 + rhrNoise + illFactor * 6.5 + (isTravel ? 2.5 : 0),
      ),
    );

    const baseSleepMin = dow === 0 || dow === 6 ? 465 : 438;
    const sleepDurationMin = Math.round(
      Math.max(
        310,
        baseSleepMin +
          progress * 14 +
          (rng() - 0.5) * 58 -
          (isTravel ? 42 : 0) +
          (isIll ? 28 : 0),
      ),
    );
    const deepRatio = 0.17 + (rng() - 0.5) * 0.04 - illFactor * 0.03;
    const remRatio = 0.22 + (rng() - 0.5) * 0.04 - (isTravel ? 0.03 : 0);
    const sleepDeepMin = Math.round(sleepDurationMin * deepRatio);
    const sleepRemMin = Math.round(sleepDurationMin * remRatio);
    const sleepLightMin = Math.max(60, sleepDurationMin - sleepDeepMin - sleepRemMin);
    const sleepAwakeMin = Math.round(24 + rng() * 28 + illFactor * 18);
    const sleepEfficiencyPct = round1(
      (sleepDurationMin / (sleepDurationMin + sleepAwakeMin)) * 100,
    );

    // Bedtime around 23:10 (-50 min) on weekdays, 23:55 (-5 min) on weekends
    const baseBedtime = dow === 0 || dow === 6 ? -5 : -50;
    const bedtimeMinFromMidnight = Math.round(
      baseBedtime + (rng() - 0.5) * 44 + (isTravel ? 55 : 0),
    );
    const wakeMinFromMidnight = bedtimeMinFromMidnight + sleepDurationMin + sleepAwakeMin;

    const spo2Pct = round1(
      Math.min(99.4, Math.max(94.2, 97.6 + (rng() - 0.5) * 1.1 - illFactor * 1.4)),
    );
    const respiratoryRateRpm = round1(
      Math.max(12.2, 14.1 - progress * 0.4 + (rng() - 0.5) * 0.8 + illFactor * 1.8),
    );
    const skinTempDeltaC = round1(
      (rng() - 0.5) * 0.45 + illFactor * 0.85 + (isTravel ? 0.15 : 0),
    );

    // VO2 max estimated on outdoor run days (Apple Watch) — gradual aerobic improvement 46 -> 50.5
    const isStrengthDay = !isIll && !isTravel && (dow === 1 || dow === 2 || dow === 4 || dow === 5);
    const isCardioDay = !isIll && (dow === 3 || dow === 6);
    const vo2Max =
      isCardioDay && dow === 6
        ? round1(46.2 + progress * 4.1 + (rng() - 0.5) * 0.7)
        : null;

    const steps = Math.round(
      Math.max(
        2200,
        (isIll ? 3800 : isCardioDay ? 11400 : isStrengthDay ? 8600 : 7200) +
          (rng() - 0.5) * 2800,
      ),
    );
    const activeZoneMin = Math.round(
      Math.max(
        0,
        (isIll ? 8 : isCardioDay ? 56 : isStrengthDay ? 38 : 16) +
          (rng() - 0.5) * 16,
      ),
    );
    const activeKcal = Math.round(
      320 + steps * 0.036 + activeZoneMin * 6.5 + (rng() - 0.5) * 80,
    );

    vitals.push({
      date,
      hrvRmssdMs,
      restingHrBpm,
      sleepDurationMin,
      sleepDeepMin,
      sleepRemMin,
      sleepLightMin,
      sleepAwakeMin,
      sleepEfficiencyPct,
      bedtimeMinFromMidnight,
      wakeMinFromMidnight,
      spo2Pct,
      respiratoryRateRpm,
      skinTempDeltaC,
      vo2Max,
      steps,
      activeZoneMin,
      activeKcal,
      source: "seed",
      syncedAt: current.toISOString(),
    });

    if (isStrengthDay && rng() > 0.12) {
      const progressionKg = Math.floor(progress * 10) * 1.25;
      const isUpper = dow === 1 || dow === 4;
      const isA = dow === 1 || dow === 2;
      const title = isUpper
        ? isA
          ? "Upper A — Strength"
          : "Upper B — Hypertrophy"
        : isA
          ? "Lower A — Squat Focus"
          : "Lower B — Hinge Focus";

      const exercises: WorkoutExercise[] = isUpper
        ? [
            {
              title: isA ? "Barbell Bench Press" : "Incline Dumbbell Press",
              sets: [
                { index: 0, type: "warmup", weightKg: isA ? 50 : 22, reps: 8, rpe: 6 },
                { index: 1, type: "normal", weightKg: round1((isA ? 77.5 : 30) + progressionKg), reps: 6, rpe: 8 },
                { index: 2, type: "normal", weightKg: round1((isA ? 77.5 : 30) + progressionKg), reps: 6, rpe: 8.5 },
                { index: 3, type: "normal", weightKg: round1((isA ? 77.5 : 30) + progressionKg), reps: 5, rpe: 9 },
              ],
            },
            {
              title: isA ? "Weighted Pull-Up" : "Chest-Supported Row",
              sets: [
                { index: 0, type: "normal", weightKg: round1((isA ? 12.5 : 65) + progressionKg * 0.6), reps: 8, rpe: 8 },
                { index: 1, type: "normal", weightKg: round1((isA ? 12.5 : 65) + progressionKg * 0.6), reps: 8, rpe: 8.5 },
                { index: 2, type: "normal", weightKg: round1((isA ? 12.5 : 65) + progressionKg * 0.6), reps: 7, rpe: 9 },
              ],
            },
            {
              title: "Overhead Press",
              sets: [
                { index: 0, type: "normal", weightKg: round1(47.5 + progressionKg * 0.5), reps: 8, rpe: 8 },
                { index: 1, type: "normal", weightKg: round1(47.5 + progressionKg * 0.5), reps: 8, rpe: 8.5 },
                { index: 2, type: "normal", weightKg: round1(47.5 + progressionKg * 0.5), reps: 7, rpe: 9 },
              ],
            },
          ]
        : [
            {
              title: isA ? "Barbell Back Squat" : "Romanian Deadlift",
              sets: [
                { index: 0, type: "warmup", weightKg: 60, reps: 6, rpe: 5.5 },
                { index: 1, type: "normal", weightKg: round1((isA ? 102.5 : 95) + progressionKg * 1.4), reps: isA ? 5 : 8, rpe: 8 },
                { index: 2, type: "normal", weightKg: round1((isA ? 102.5 : 95) + progressionKg * 1.4), reps: isA ? 5 : 8, rpe: 8.5 },
                { index: 3, type: "normal", weightKg: round1((isA ? 102.5 : 95) + progressionKg * 1.4), reps: isA ? 5 : 8, rpe: 9 },
              ],
            },
            {
              title: isA ? "Bulgarian Split Squat" : "Leg Press",
              sets: [
                { index: 0, type: "normal", weightKg: round1((isA ? 24 : 160) + progressionKg), reps: 10, rpe: 8 },
                { index: 1, type: "normal", weightKg: round1((isA ? 24 : 160) + progressionKg), reps: 10, rpe: 8.5 },
                { index: 2, type: "normal", weightKg: round1((isA ? 24 : 160) + progressionKg), reps: 9, rpe: 9 },
              ],
            },
          ];

      let volumeKg = 0;
      let totalSets = 0;
      for (const ex of exercises) {
        for (const s of ex.sets) {
          totalSets += 1;
          if (s.weightKg && s.reps) {
            volumeKg += s.weightKg * s.reps;
          }
        }
      }

      const durationMin = Math.round(52 + rng() * 18);
      const started = new Date(`${date}T07:30:00Z`);
      const ended = new Date(started.getTime() + durationMin * 60_000);

      workouts.push({
        id: `seed-hevy-${date}`,
        externalId: `hevy-seed-${date}`,
        source: "hevy",
        category: "strength",
        title,
        startedAt: started.toISOString(),
        endedAt: ended.toISOString(),
        date,
        durationMin,
        volumeKg: Math.round(volumeKg),
        totalSets,
        distanceKm: null,
        avgPaceMinPerKm: null,
        avgHrBpm: Math.round(118 + rng() * 14),
        maxHrBpm: Math.round(148 + rng() * 14),
        activeKcal: Math.round(310 + durationMin * 3.8),
        hrZones: {
          z1: Math.round(durationMin * 0.45),
          z2: Math.round(durationMin * 0.35),
          z3: Math.round(durationMin * 0.16),
          z4: Math.round(durationMin * 0.04),
          z5: 0,
        },
        exercises,
        notes: null,
      });
    } else if (isCardioDay && rng() > 0.22) {
      const durationMin = Math.round(38 + rng() * 24);
      const started = new Date(`${date}T08:00:00Z`);
      const ended = new Date(started.getTime() + durationMin * 60_000);
      const isAppleWatch = dow === 6;
      const isTempo = isAppleWatch && i % 3 === 0;
      const pace = isAppleWatch
        ? round2((isTempo ? 4.85 : 5.45) - progress * 0.22 + (rng() - 0.5) * 0.15)
        : null;
      const distanceKm = isAppleWatch && pace
        ? round2(durationMin / pace)
        : round2(durationMin * 0.42);

      workouts.push({
        id: `seed-${isAppleWatch ? "aw" : "gh"}-${date}`,
        externalId: `${isAppleWatch ? "aw" : "gh"}-seed-${date}`,
        source: isAppleWatch ? "apple_health" : "google_health",
        category: "cardio",
        title: isAppleWatch
          ? isTempo
            ? "Tempo Outdoor Run"
            : "Zone 2 Outdoor Run"
          : "Zone 2 Cycling",
        startedAt: started.toISOString(),
        endedAt: ended.toISOString(),
        date,
        durationMin,
        volumeKg: null,
        totalSets: null,
        distanceKm,
        avgPaceMinPerKm: pace,
        avgHrBpm: Math.round((isTempo ? 158 : 138) + rng() * 8),
        maxHrBpm: Math.round((isTempo ? 176 : 154) + rng() * 8),
        activeKcal: Math.round(durationMin * (isTempo ? 11.5 : 9.6)),
        hrZones: isTempo
          ? {
              z1: Math.round(durationMin * 0.08),
              z2: Math.round(durationMin * 0.24),
              z3: Math.round(durationMin * 0.28),
              z4: Math.round(durationMin * 0.32),
              z5: Math.round(durationMin * 0.08),
            }
          : {
              z1: Math.round(durationMin * 0.1),
              z2: Math.round(durationMin * 0.72),
              z3: Math.round(durationMin * 0.16),
              z4: Math.round(durationMin * 0.02),
              z5: 0,
            },
        exercises: [],
        notes: isAppleWatch ? "Recorded on Apple Watch" : "Steady aerobic base session",
      });
    }

    if (i >= days - 21) {
      const meals: Array<{
        mealType: FoodLog["mealType"];
        hour: string;
        description: string;
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
        source: FoodLog["source"];
      }> = [
        {
          mealType: "breakfast",
          hour: "08:15:00Z",
          description: i % 2 === 0 ? "Greek yogurt, oats, blueberries & walnuts" : "3 eggs on sourdough toast with avocado",
          calories: i % 2 === 0 ? 520 : 560,
          proteinG: i % 2 === 0 ? 34 : 28,
          carbsG: i % 2 === 0 ? 58 : 38,
          fatG: i % 2 === 0 ? 17 : 31,
          fiberG: i % 2 === 0 ? 9 : 8,
          source: "mcp",
        },
        {
          mealType: "lunch",
          hour: "13:00:00Z",
          description: i % 3 === 0 ? "Grilled salmon rice bowl with edamame & greens" : "Chicken thigh, roasted sweet potato & broccoli",
          calories: i % 3 === 0 ? 740 : 690,
          proteinG: i % 3 === 0 ? 48 : 54,
          carbsG: i % 3 === 0 ? 68 : 62,
          fatG: i % 3 === 0 ? 28 : 22,
          fiberG: 10,
          source: "mcp",
        },
        {
          mealType: "dinner",
          hour: "19:20:00Z",
          description: i % 2 === 0 ? "Lean beef stir-fry with jasmine rice" : "Cod fillet, quinoa, roasted zucchini & olive oil",
          calories: i % 2 === 0 ? 780 : 660,
          proteinG: i % 2 === 0 ? 52 : 46,
          carbsG: i % 2 === 0 ? 74 : 58,
          fatG: i % 2 === 0 ? 26 : 23,
          fiberG: 8,
          source: i % 4 === 0 ? "ui" : "mcp",
        },
      ];

      if (isStrengthDay) {
        meals.push({
          mealType: "snack",
          hour: "16:30:00Z",
          description: "Whey protein shake & banana",
          calories: 250,
          proteinG: 30,
          carbsG: 29,
          fatG: 2,
          fiberG: 3,
          source: "mcp",
        });
      }

      for (let m = 0; m < meals.length; m++) {
        const meal = meals[m];
        const jitter = 0.94 + rng() * 0.12;
        foodLogs.push({
          id: `seed-food-${date}-${m}`,
          loggedAt: `${date}T${meal.hour}`,
          date,
          mealType: meal.mealType,
          description: meal.description,
          calories: Math.round(meal.calories * jitter),
          proteinG: round1(meal.proteinG * jitter),
          carbsG: round1(meal.carbsG * jitter),
          fatG: round1(meal.fatG * jitter),
          fiberG: round1(meal.fiberG * jitter),
          source: meal.source,
          notes: meal.source === "mcp" ? "Logged via MCP" : null,
        });
      }
    }
  }

  return { vitals, workouts, foodLogs };
}
