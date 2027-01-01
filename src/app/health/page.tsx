import { HealthChartsView } from "@/components/HealthChartsView";
import { getUserHealthStatus, getVitals, getWorkouts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HealthPage() {
  const [vitals, workouts, userStatus] = await Promise.all([
    getVitals(),
    getWorkouts(),
    getUserHealthStatus(),
  ]);

  return (
    <HealthChartsView
      initialVitals={vitals}
      initialWorkouts={workouts}
      userStatusKind={userStatus.status}
    />
  );
}
