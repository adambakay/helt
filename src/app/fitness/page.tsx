import { FitnessView } from "@/components/FitnessView";
import { getVitals, getWorkouts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function FitnessPage() {
  const [allWorkouts, vitals] = await Promise.all([getWorkouts(), getVitals()]);
  const workouts = allWorkouts.filter((w) => w.title.toLowerCase() !== "nap");
  return <FitnessView initialWorkouts={workouts} initialVitals={vitals} />;
}
