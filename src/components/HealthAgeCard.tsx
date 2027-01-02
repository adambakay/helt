"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { SegmentedControl } from "@/components/SegmentedControl";
import type { HealthAgeSummary } from "@/lib/analytics";
import type { BiologicalSex, UserProfile } from "@/types/health";

function formatShortIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function HealthAgeCard({
  summary,
  profile,
  onProfileChange,
  compact = false,
}: {
  summary: HealthAgeSummary;
  profile: UserProfile;
  onProfileChange: (next: UserProfile) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [birthDateDraft, setBirthDateDraft] = useState(profile.birthDate);
  const [sexDraft, setSexDraft] = useState<BiologicalSex>(profile.sex);
  const [saving, setSaving] = useState(false);
  const editRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBirthDateDraft(profile.birthDate);
    setSexDraft(profile.sex);
  }, [profile]);

  useEffect(() => {
    if (!editing) return;
    const onDown = (e: MouseEvent) => {
      if (editRef.current && !editRef.current.contains(e.target as Node)) {
        setEditing(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditing(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [editing]);

  async function saveProfile() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateDraft)) return;
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          birthDate: birthDateDraft,
          sex: sexDraft,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as UserProfile;
        onProfileChange(updated);
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  }

  const isYounger = summary.deltaYears <= -0.1;
  const isOlder = summary.deltaYears >= 0.1;
  const accent = isYounger
    ? "var(--accent-olive)"
    : isOlder
      ? "var(--accent-mustard)"
      : "var(--data-sleep)";

  const deltaLabel = isYounger
    ? `${Math.abs(summary.deltaYears).toFixed(1)} yrs younger`
    : isOlder
      ? `${summary.deltaYears.toFixed(1)} yrs older`
      : "On chronological age";

  const paceColor =
    summary.paceOfAging <= 0.92
      ? "var(--accent-olive)"
      : summary.paceOfAging >= 1.08
        ? "var(--accent-mustard)"
        : "var(--ink-secondary)";

  const markerPct = Math.max(
    4,
    Math.min(96, ((summary.deltaYears + 8) / 16) * 100),
  );

  if (compact) {
    return (
      <section
        aria-label="Health Age"
        className="glass-card flex h-full flex-col justify-between p-4 sm:p-5"
        style={{
          backgroundImage: `radial-gradient(200px 110px at 94% 12%, color-mix(in oklab, ${accent} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
        }}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="card-label">Health Age</h2>
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              Weekly · {formatShortIso(summary.updatedDate)}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums">
            <span
              className="kpi"
              style={{ color: accent }}
            >
              {summary.healthAge.toFixed(1)}
            </span>
            <span className="kpi-unit">
              / {summary.chronologicalAge} yrs
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className="badge tabular-nums"
              style={{
                backgroundColor: `color-mix(in oklab, ${accent} 15%, transparent)`,
                color: accent,
              }}
            >
              {deltaLabel}
            </span>
            <span className="badge tabular-nums">
              <span className="text-[var(--ink-muted)]">Pace</span>
              <span className="font-medium" style={{ color: paceColor }}>
                {summary.paceOfAging.toFixed(1)}×
              </span>
            </span>
          </div>

          {/* Relative age bar (-8 yrs -> 0 -> +8 yrs) */}
          <div className="mt-4">
            <div className="relative h-2 w-full rounded-full bg-[var(--bg-elevated)]">
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${markerPct}%`,
                  backgroundColor: accent,
                  opacity: 0.35,
                }}
              />
              <span
                className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
                style={{ left: `${markerPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
              <span>−8 yrs</span>
              <span>Chronological</span>
              <span>+8 yrs</span>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Health Age"
      className="glass-card p-4 sm:p-5"
      style={{
        backgroundImage: `radial-gradient(240px 120px at 96% 12%, color-mix(in oklab, ${accent} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-2 tabular-nums">
            <h2 className="card-label">Health Age</h2>
            <span
              className="kpi"
              style={{ color: accent }}
            >
              {summary.healthAge.toFixed(1)}
            </span>
            <span className="kpi-unit">
              / {summary.chronologicalAge} yrs
            </span>
          </div>

          <span
            className="badge tabular-nums"
            style={{
              backgroundColor: `color-mix(in oklab, ${accent} 15%, transparent)`,
              color: accent,
            }}
          >
            {deltaLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
            Weekly · {formatShortIso(summary.updatedDate)}
          </span>

          <div className="badge tabular-nums">
            <span className="text-[var(--ink-muted)]">Pace of aging</span>
            <span className="font-medium" style={{ color: paceColor }}>
              {summary.paceOfAging.toFixed(1)}×
            </span>
          </div>

          <Link
            href="/health-age"
            className="btn-tactile btn btn-secondary btn-sm"
          >
            <span>Details</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.7} />
          </Link>

          <div ref={editRef} className="relative">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-label="Edit age and sex"
              title="Edit age & sex"
              className="btn-tactile btn-icon btn-secondary"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>

            {editing && (
              <div
                role="dialog"
                aria-label="Edit profile for Health Age"
                className="glass-popover absolute right-0 top-[calc(100%+8px)] z-50 w-[240px] origin-top-right p-4"
              >
                <div className="mb-3 card-label">
                  Baseline profile
                </div>
                <div className="space-y-3">
                  <label className="block text-[11px] text-[var(--ink-secondary)]">
                    Birth date
                    <input
                      type="date"
                      value={birthDateDraft}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setBirthDateDraft(e.target.value)}
                      className="field mt-1 tabular-nums"
                    />
                  </label>

                  <SegmentedControl
                    label="Sex"
                    options={[
                      { key: "male", label: "Male" },
                      { key: "female", label: "Female" },
                      { key: "not_specified", label: "N/A" },
                    ]}
                    value={sexDraft}
                    onChange={setSexDraft}
                  />

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="btn-tactile btn btn-ghost btn-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      aria-busy={saving}
                      onClick={() => void saveProfile()}
                      className="btn-tactile btn btn-primary btn-sm"
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Visual continuum bar (-8 yrs younger -> +8 yrs older) */}
      <div className="mt-4">
        <div className="relative h-2 w-full rounded-full bg-gradient-to-r from-[var(--accent-olive)] via-[var(--data-sleep)] to-[var(--accent-mustard)] opacity-85">
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-canvas)]"
            style={{ left: `${markerPct}%`, backgroundColor: "var(--ink-primary)" }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Drivers always visible */}
      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
        {summary.factors.map((f) => {
          const c =
            f.status === "younger"
              ? "var(--accent-olive)"
              : f.status === "older"
                ? "var(--accent-mustard)"
                : "var(--ink-secondary)";
          const sign = f.deltaYears > 0 ? "+" : "";
          return (
            <div key={f.key} className="min-w-0">
              <div className="meta">{f.label}</div>
              <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                <span className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                  {f.valueLabel}
                </span>
                <span className="shrink-0 text-[12px] font-medium" style={{ color: c }}>
                  {sign}
                  {f.deltaYears.toFixed(1)}y
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
