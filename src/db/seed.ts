import { generateSeedDataset } from "@/lib/seed-data";
import { createFoodLog, upsertVitals, upsertWorkouts } from "@/lib/store";

async function main() {
  console.log("Generating 180 days of Baseline health data...");
  const { vitals, workouts, foodLogs } = generateSeedDataset(180);

  const vCount = await upsertVitals(vitals);
  const wCount = await upsertWorkouts(workouts);
  for (const log of foodLogs) {
    await createFoodLog({
      description: log.description,
      calories: log.calories,
      proteinG: log.proteinG,
      carbsG: log.carbsG,
      fatG: log.fatG,
      fiberG: log.fiberG,
      mealType: log.mealType,
      date: log.date,
      loggedAt: log.loggedAt,
      source: log.source,
      notes: log.notes,
    });
  }

  console.log(`Seeded ${vCount} daily vitals, ${wCount} workouts, ${foodLogs.length} food logs.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
