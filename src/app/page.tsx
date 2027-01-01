import { TrendsDashboard } from "@/components/TrendsDashboard";
import {
  getFoodLogs,
  getIntegrationStatus,
  getUserHealthStatus,
  getUserProfile,
  getVitals,
  getWorkouts,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [vitals, workouts, foodLogs, status, userStatus, profile] = await Promise.all([
    getVitals(),
    getWorkouts(),
    getFoodLogs(),
    getIntegrationStatus(),
    getUserHealthStatus(),
    getUserProfile(),
  ]);

  return (
    <TrendsDashboard
      initialVitals={vitals}
      initialWorkouts={workouts}
      initialFoodLogs={foodLogs}
      initialUserStatus={userStatus}
      initialProfile={profile}
      storageMode={status.storageMode}
    />
  );
}
