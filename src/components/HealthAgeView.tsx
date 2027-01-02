"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/components/chart-theme";
import { SlidersHorizontal } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  computeHealthAge,
  type HealthAgeMetricDetail,
} from "@/lib/analytics";
import type { BiologicalSex, DailyVital, UserProfile, Workout } from "@/types/health";

function formatMonthLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function SegmentedMetricCard({ metric }: { metric: HealthAgeMetricDetail }) {
  const segments = 10;
  const toPct = (val: number | null) => {
    if (val === null) return null;
    const raw = (val - metric.min) / Math.max(0.0001, metric.max - metric.min);
    return Math.max(2, Math.min(98, raw * 100));
  };

  const pct6m = toPct(metric.avg6m);
  const pct30d = toPct(metric.avg30d);

  const deltaColor =
    metric.status === "younger"
      ? "var(--data-positive)"
      : metric.status === "older"
        ? "var(--accent-mustard)"
        : "var(--ink-secondary)";
  const sign = metric.deltaYears > 0 ? "+" : "";

  const segmentColor = (idx: number) => {
    const pos = metric.inverted ? segments - 1 - idx : idx;
    if (pos <= 3) return "var(--accent-mustard)"; // amber/orange zone
    if (pos === 4) return "var(--chart-neutral)"; // neutral middle
    return "var(--data-positive)"; // green optimal zone
  };

  return (
    <div className="glass-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="card-label">{metric.label}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] tabular-nums">
            <span className="font-medium text-[var(--ink-primary)]">
              <span aria-hidden="true">▼</span>
              <span className="sr-only">6-month average</span> {metric.avg6mLabel}
            </span>
            <span className="text-[var(--ink-muted)]">
              <span aria-hidden="true">▲</span>
              <span className="sr-only">30-day average</span> {metric.avg30dLabel}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right tabular-nums">
          <div className="text-[15px] font-medium leading-none" style={{ color: deltaColor }}>
            {sign}
            {metric.deltaYears.toFixed(1)}
          </div>
          <div className="meta mt-1">yrs</div>
        </div>
      </div>

      {/* Segmented bar with 6-month (top ▼) & 30-day (bottom ▲) pointers */}
      <div className="relative mt-3 mb-1 py-2.5">
        {pct6m !== null && (
          <div
            className="absolute top-0 -translate-x-1/2"
            style={{ left: `${pct6m}%` }}
            title={`6-month avg: ${metric.avg6mLabel}`}
          >
            <div className="h-0 w-0 border-x-[4px] border-t-[5px] border-x-transparent border-t-[var(--ink-primary)]" />
          </div>
        )}

        <div className="grid grid-cols-10 gap-1">
          {Array.from({ length: segments }).map((_, i) => {
            const segCenterPct = ((i + 0.5) / segments) * 100;
            const active =
              pct6m !== null &&
              (metric.inverted ? segCenterPct >= pct6m : segCenterPct <= pct6m);
            return (
              <div
                key={i}
                className="h-1.5 rounded-[2px] transition-opacity"
                style={{
                  backgroundColor: segmentColor(i),
                  opacity: active ? 0.95 : 0.25,
                }}
              />
            );
          })}
        </div>

        {pct30d !== null && (
          <div
            className="absolute bottom-0 -translate-x-1/2"
            style={{ left: `${pct30d}%` }}
            title={`30-day avg: ${metric.avg30dLabel}`}
          >
            <div className="h-0 w-0 border-x-[4px] border-b-[5px] border-x-transparent border-b-[var(--ink-secondary)]" />
          </div>
        )}
      </div>

      <div className="meta flex items-center justify-between tabular-nums">
        <span>{metric.minLabel}</span>
        <span>{metric.maxLabel}</span>
      </div>
    </div>
  );
}

export function HealthAgeView({
  initialVitals,
  initialWorkouts,
  initialProfile,
}: {
  initialVitals: DailyVital[];
  initialWorkouts: Workout[];
  initialProfile: UserProfile;
}) {
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [editing, setEditing] = useState(false);
  const [birthDateDraft, setBirthDateDraft] = useState(initialProfile.birthDate);
  const [sexDraft, setSexDraft] = useState<BiologicalSex>(initialProfile.sex);
  const [saving, setSaving] = useState(false);

  const summary = useMemo(
    () =>
      computeHealthAge(
        initialVitals,
        initialWorkouts,
        profile.chronologicalAge,
        profile.sex,
      ),
    [initialVitals, initialWorkouts, profile],
  );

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
        setProfile(updated);
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  }

  const isYounger = summary.deltaYears <= -0.1;
  const isOlder = summary.deltaYears >= 0.1;
  const accent = isYounger ? "var(--data-positive)" : isOlder ? "var(--accent-mustard)" : "var(--data-sleep)";

  // Pace of Aging tick gauge (-1.0x to 3.0x -> 41 ticks)
  const totalTicks = 41;
  const paceNorm = (summary.paceOfAging - -1.0) / 4.0;
  const activeTickIdx = Math.round(Math.max(0, Math.min(1, paceNorm)) * (totalTicks - 1));

  const sleepMetrics = summary.metrics.filter((m) => m.category === "sleep");
  const strainMetrics = summary.metrics.filter((m) => m.category === "strain");
  const fitnessMetrics = summary.metrics.filter((m) => m.category === "fitness");

  const ageDomain = useMemo(() => {
    const vals = summary.weeklyHistory.flatMap((p) => [p.healthAge, p.chronologicalAge]);
    if (vals.length === 0) return [20, 40] as [number, number];
    const min = Math.floor(Math.min(...vals) - 2);
    const max = Math.ceil(Math.max(...vals) + 2);
    return [min, max] as [number, number];
  }, [summary.weeklyHistory]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ageing"
        meta={
          <span className="meta tabular-nums">
            Updated weekly · {formatMonthLabel(summary.updatedDate)}
          </span>
        }
      >
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          className="btn-tactile btn btn-secondary"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
          <span className="tabular-nums">
            {profile.chronologicalAge.toFixed(1)} yrs ·{" "}
            {profile.sex === "male" ? "Male" : profile.sex === "female" ? "Female" : "Sex not set"}
          </span>
        </button>
      </PageHeader>

      {editing && (
        <div className="glass-card flex flex-wrap items-end gap-4 p-4 sm:p-5">
          <label className="field-label">
            Birth date
            <input
              type="date"
              value={birthDateDraft}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setBirthDateDraft(e.target.value)}
              className="field mt-2 tabular-nums"
            />
          </label>
          <SegmentedControl
            label="Sex"
            options={[
              { key: "male", label: "Male" },
              { key: "female", label: "Female" },
              { key: "not_specified", label: "Not specified" },
            ]}
            value={sexDraft}
            onChange={setSexDraft}
          />
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-tactile btn btn-ghost"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              aria-busy={saving}
              onClick={() => void saveProfile()}
              className="btn-tactile btn btn-primary"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}

      {/* Hero Health Age Orb + Pace of Aging Gauge */}
      <section
        className="glass-card p-4 sm:p-5 sm:py-8"
        style={{
          backgroundImage: `radial-gradient(320px 180px at 50% 35%, color-mix(in oklab, ${accent} 18%, transparent), transparent 72%), var(--glass-card-bg)`,
        }}
      >
        <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-3">
          <div className="text-center sm:text-left">
            <div
              className="kpi tabular-nums"
              style={{ color: accent }}
            >
              {Math.abs(summary.deltaYears).toFixed(1)}
            </div>
            <div className="card-label mt-2">
              {isYounger
                ? "Years younger"
                : isOlder
                  ? "Years older"
                  : "On chronological age"}
            </div>
          </div>

          <div className="flex justify-center">
            <div
              className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-2"
              style={{
                borderColor: `color-mix(in oklab, ${accent} 65%, transparent)`,
                background: `radial-gradient(circle at 50% 42%, color-mix(in oklab, ${accent} 24%, var(--bg-surface)), var(--bg-canvas) 78%)`,
                boxShadow: `0 0 42px -10px color-mix(in oklab, ${accent} 45%, transparent)`,
              }}
            >
              <span className="kpi tabular-nums">
                {summary.healthAge.toFixed(1)}
              </span>
              <span className="card-label mt-2">
                Health Age
              </span>
            </div>
          </div>

          <div className="text-center sm:text-right">
            <div className="kpi tabular-nums">
              {summary.paceOfAging.toFixed(1)}×
            </div>
            <div className="card-label mt-2">
              Pace of aging
            </div>
          </div>
        </div>

        {/* Pace of Aging horizontal tick gauge (-1.0x -> 1.0x -> 3.0x) */}
        <div className="mx-auto mt-8 max-w-[560px]">
          <div className="flex items-end justify-between">
            {Array.from({ length: totalTicks }).map((_, i) => {
              const dist = Math.abs(i - activeTickIdx);
              const isPointer = dist === 0;
              const isNear = dist <= 2;
              return (
                <span
                  key={i}
                  className="block w-0.5 rounded-full"
                  style={{
                    height: isPointer ? 22 : isNear ? 16 : 12,
                    backgroundColor: isPointer
                      ? "var(--ink-primary)"
                      : isNear
                        ? accent
                        : "var(--border-strong)",
                    opacity: isPointer ? 1 : isNear ? 0.85 : 0.45,
                  }}
                />
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-muted)]">
            <span>−1.0×</span>
            <span>1.0×</span>
            <span>3.0×</span>
          </div>
        </div>
      </section>

      {/* Trend View: Health Age Trend + Pace of Aging Trend */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="card-title">
              Health Age trend
            </h2>
            <div className="legend">
              <span>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                Health Age
              </span>
              <span>
                <span className="h-2 w-2 rounded-full bg-[var(--ink-primary)]" />
                Chronological
              </span>
            </div>
          </div>

          <div className="mt-4 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={summary.weeklyHistory}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v: string) => formatMonthLabel(v)}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={32}
                />
                <YAxis
                  domain={ageDomain}
                  width={36}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  labelFormatter={(l) => `Week of ${formatMonthLabel(String(l))}`}
                />
                <Line
                  type="monotone"
                  dataKey="chronologicalAge"
                  name="Chronological age"
                  stroke="var(--ink-primary)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="stepAfter"
                  dataKey="healthAge"
                  name="Health Age"
                  stroke={accent}
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="card-title">
              Pace of aging trend
            </h2>
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              1.0× baseline
            </span>
          </div>

          <div className="mt-4 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={summary.weeklyHistory}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v: string) => formatMonthLabel(v)}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={32}
                />
                <YAxis
                  domain={[-1, 3]}
                  ticks={[-1, 0, 1, 2, 3]}
                  tickFormatter={(v: number) => `${v.toFixed(1)}×`}
                  width={42}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine y={1} stroke="var(--ink-primary)" strokeOpacity={0.55} />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(v: number) => [`${v.toFixed(1)}×`, "Pace of aging"]}
                  labelFormatter={(l) => `Week of ${formatMonthLabel(String(l))}`}
                />
                <Line
                  type="monotone"
                  dataKey="paceOfAging"
                  name="Pace of aging"
                  stroke="var(--chart-1)"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Legend for 6-month vs 30-day pointers */}
      <div className="legend sm:justify-end">
        <span>
          <span aria-hidden="true" className="text-[var(--ink-primary)]">▼</span> 6-Month avg (Health Age)
        </span>
        <span>
          <span aria-hidden="true" className="text-[var(--ink-muted)]">▲</span> 30-Day avg (Pace of Aging)
        </span>
      </div>

      {/* Pillar 1: Sleep */}
      <section className="space-y-3">
        <h2 className="section-title">Sleep</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sleepMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>

      {/* Pillar 2: Strain */}
      <section className="space-y-3">
        <h2 className="section-title">Strain</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {strainMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>

      {/* Pillar 3: Fitness */}
      <section className="space-y-3">
        <h2 className="section-title">Fitness</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {fitnessMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>
    </div>
  );
}
