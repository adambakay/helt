"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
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
      : "#3dd6c8";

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
        className="glass-card flex h-full flex-col justify-between rounded-[7px] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(200px 110px at 94% 12%, color-mix(in oklab, ${accent} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
        }}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
              Health Age
            </span>
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              Weekly · {formatShortIso(summary.updatedDate)}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums">
            <span
              className="text-[36px] font-light leading-none tracking-[-0.025em]"
              style={{ color: accent }}
            >
              {summary.healthAge.toFixed(1)}
            </span>
            <span className="text-[13px] text-[var(--ink-muted)]">
              / {summary.chronologicalAge} yrs
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums"
              style={{
                backgroundColor: `color-mix(in oklab, ${accent} 15%, transparent)`,
                color: accent,
              }}
            >
              {deltaLabel}
            </span>
            <span className="glass-pill-track inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] tabular-nums">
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
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
                style={{ left: `${markerPct}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] tabular-nums text-[var(--ink-muted)]">
              <span>-8 yrs</span>
              <span>Chronological</span>
              <span>+8 yrs</span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[12px]">
          <span className="text-[var(--ink-muted)]">
            {summary.factors.length} open-formula drivers
          </span>
          <Link
            href="/health-age"
            className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <span>Ageing</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.7} />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Health Age"
      className="glass-card rounded-[7px] p-4 sm:rounded-[7px] sm:p-6"
      style={{
        backgroundImage: `radial-gradient(240px 120px at 96% 12%, color-mix(in oklab, ${accent} 16%, transparent), transparent 72%), var(--glass-card-bg)`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Health Age
            </span>
            <span
              className="text-[30px] font-light leading-none tracking-[-0.025em] sm:text-[36px]"
              style={{ color: accent }}
            >
              {summary.healthAge.toFixed(1)}
            </span>
            <span className="text-[13px] text-[var(--ink-muted)]">
              / {summary.chronologicalAge} yrs
            </span>
          </div>

          <span
            className="rounded-full px-2.5 py-0.5 text-[12px] font-medium tabular-nums"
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

          <div className="glass-pill-track inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12px] tabular-nums">
            <span className="text-[var(--ink-muted)]">Pace of aging</span>
            <span className="font-medium" style={{ color: paceColor }}>
              {summary.paceOfAging.toFixed(1)}×
            </span>
          </div>

          <Link
            href="/health-age"
            className="btn-tactile inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-3 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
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
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>

            {editing && (
              <div
                role="dialog"
                aria-label="Edit profile for Health Age"
                className="glass-popover absolute right-0 top-[calc(100%+8px)] z-50 w-[240px] origin-top-right rounded-[10px] p-4"
              >
                <div className="mb-3 text-[12px] font-medium text-[var(--ink-secondary)]">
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
                      className="mt-1 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                    />
                  </label>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "male", label: "Male" },
                        { id: "female", label: "Female" },
                        { id: "not_specified", label: "N/A" },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSexDraft(s.id)}
                        className={`btn-tactile rounded-full border py-1.5 text-[11px] ${
                          sexDraft === s.id
                            ? "border-[var(--border-strong)] bg-[var(--cta-bg)] font-medium text-[var(--cta-text)]"
                            : "border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="btn-tactile rounded-full px-3 py-1 text-[12px] text-[var(--ink-secondary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveProfile()}
                      className="btn-tactile rounded-full bg-[var(--cta-bg)] px-3.5 py-1 text-[12px] font-medium text-[var(--cta-text)] disabled:opacity-50"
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
        <div className="relative h-1.5 w-full rounded-full bg-gradient-to-r from-[var(--accent-olive)] via-[#3dd6c8] to-[var(--accent-mustard)] opacity-85">
          <span
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-canvas)] shadow-md"
            style={{ left: `${markerPct}%`, backgroundColor: "var(--ink-primary)" }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Drivers always visible */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
        {summary.factors.map((f) => {
          const c =
            f.status === "younger"
              ? "var(--accent-olive)"
              : f.status === "older"
                ? "var(--accent-mustard)"
                : "var(--ink-secondary)";
          const sign = f.deltaYears > 0 ? "+" : "";
          return (
            <div
              key={f.key}
              className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 py-2.5"
            >
              <div className="text-[11px] text-[var(--ink-muted)]">{f.label}</div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5 tabular-nums">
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
