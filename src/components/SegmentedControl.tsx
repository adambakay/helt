"use client";

/** Canonical single-choice switch. Used for time ranges, units, chart tabs and filters. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ key: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="glass-pill-track segmented">
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          aria-pressed={value === opt.key}
          onClick={() => onChange(opt.key)}
          className="btn-tactile segmented-item"
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
