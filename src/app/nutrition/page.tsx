import { NutritionView } from "@/components/NutritionView";
import { getFoodLogs, getUserProfile, getVitals } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function NutritionPage() {
  const [logs, profile, vitals] = await Promise.all([
    getFoodLogs(),
    getUserProfile(),
    getVitals(),
  ]);
  return (
    <NutritionView
      initialLogs={logs}
      initialProfile={profile}
      initialVitals={vitals}
    />
  );
}
