import { HealthAgeView } from "@/components/HealthAgeView";
import { getUserProfile, getVitals, getWorkouts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HealthAgePage() {
  const [vitals, workouts, profile] = await Promise.all([
    getVitals(),
    getWorkouts(),
    getUserProfile(),
  ]);

  return (
    <HealthAgeView
      initialVitals={vitals}
      initialWorkouts={workouts}
      initialProfile={profile}
    />
  );
}
