import { SleepView } from "@/components/SleepView";
import { getVitals } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SleepPage() {
  const vitals = await getVitals();
  return <SleepView initialVitals={vitals} />;
}
