import { PageHeader } from "@/components/PageHeader";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Privacy Policy" />
      <div className="glass-card space-y-4 p-4 text-[15px] sm:p-5 leading-relaxed text-[var(--ink-secondary)]">
        <p>
          Baseline is a private, single-user personal health dashboard hosted for the sole use of its owner.
        </p>
        <p>
          Health metrics, sleep data, workouts, and nutrition entries pulled from Google Health API, Hevy, or Apple Health are stored solely in the owner&apos;s private database and are never sold, shared, or transmitted to third parties.
        </p>
        <p>
          You can revoke Google Health API access at any time from your Google Account security settings.
        </p>
      </div>
    </div>
  );
}
