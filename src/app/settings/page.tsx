import { SettingsView } from "@/components/SettingsView";
import { getIntegrationStatus, getUserProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [status, profile] = await Promise.all([
    getIntegrationStatus(),
    getUserProfile(),
  ]);
  const appBaseUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";

  return (
    <SettingsView
      initialStatus={status}
      initialProfile={profile}
      appBaseUrl={appBaseUrl}
    />
  );
}
