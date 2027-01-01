export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-[32px] font-light tracking-[-0.025em] text-[var(--ink-primary)]">
        Privacy Policy
      </h1>
      <div className="glass-card space-y-4 rounded-[7px] p-6 text-[14px] leading-relaxed text-[var(--ink-secondary)]">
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
