import { TrendsDashboard } from "@/components/TrendsDashboard";
import {
  getIntegrationStatus,
  getUserHealthStatus,
  getUserProfile,
  getVitals,
  getWorkouts,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [vitals, workouts, status, userStatus, profile] = await Promise.all([
    getVitals(),
    getWorkouts(),
    getIntegrationStatus(),
    getUserHealthStatus(),
    getUserProfile(),
  ]);

  return (
    <TrendsDashboard
      initialVitals={vitals}
      initialWorkouts={workouts}
      initialUserStatus={userStatus}
      initialProfile={profile}
      storageMode={status.storageMode}
    />
  );
}
