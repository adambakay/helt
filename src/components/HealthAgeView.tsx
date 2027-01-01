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
import { SlidersHorizontal } from "lucide-react";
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
      ? "#43d98d"
      : metric.status === "older"
        ? "var(--accent-mustard)"
        : "var(--ink-secondary)";
  const sign = metric.deltaYears > 0 ? "+" : "";

  const segmentColor = (idx: number) => {
    const pos = metric.inverted ? segments - 1 - idx : idx;
    if (pos <= 3) return "#d9923b"; // amber/orange zone
    if (pos === 4) return "#7c8594"; // neutral middle
    return "#38c97d"; // green optimal zone
  };

  return (
    <div className="glass-card rounded-[7px] px-3.5 py-3 sm:px-4 sm:py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-medium tracking-[0.06em] uppercase text-[var(--ink-secondary)]">
            {metric.label}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[11.5px] tabular-nums">
            <span className="font-medium text-[var(--ink-primary)]">
              ▼ {metric.avg6mLabel}
            </span>
            <span className="text-[var(--ink-muted)]">
              ▲ {metric.avg30dLabel}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right tabular-nums">
          <div className="text-[15px] font-medium leading-none" style={{ color: deltaColor }}>
            {sign}
            {metric.deltaYears.toFixed(1)}
          </div>
          <div className="mt-0.5 text-[9.5px] text-[var(--ink-muted)]">yrs</div>
        </div>
      </div>

      {/* Segmented bar with 6-month (top ▼) & 30-day (bottom ▲) pointers */}
      <div className="relative mt-2.5 mb-1 pt-2.5 pb-2.5">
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

      <div className="flex items-center justify-between text-[9.5px] tabular-nums text-[var(--ink-muted)]">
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
  const accent = isYounger ? "#43d98d" : isOlder ? "var(--accent-mustard)" : "#3dd6c8";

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
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
            Ageing
          </h1>
          <span className="text-[12px] tabular-nums text-[var(--ink-muted)]">
            Updated weekly · {formatMonthLabel(summary.updatedDate)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>
            {profile.chronologicalAge.toFixed(1)} yrs ·{" "}
            {profile.sex === "not_specified" ? "Not specified" : profile.sex}
          </span>
        </button>
      </header>

      {editing && (
        <div className="glass-card flex flex-wrap items-end gap-4 rounded-[7px] p-5">
          <label className="block text-[12px] text-[var(--ink-secondary)]">
            Birth date
            <input
              type="date"
              value={birthDateDraft}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setBirthDateDraft(e.target.value)}
              className="mt-1.5 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </label>
          <div className="flex gap-1.5">
            {(
              [
                { id: "male", label: "Male" },
                { id: "female", label: "Female" },
                { id: "not_specified", label: "Not specified" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSexDraft(s.id)}
                className={`btn-tactile rounded-full border px-4 py-2 text-[12px] ${
                  sexDraft === s.id
                    ? "border-[var(--border-strong)] bg-[var(--cta-bg)] font-medium text-[var(--cta-text)]"
                    : "border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-tactile rounded-full px-3.5 py-2 text-[12px] text-[var(--ink-secondary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveProfile()}
              className="btn-tactile rounded-full bg-[var(--cta-bg)] px-5 py-2 text-[12px] font-medium text-[var(--cta-text)] disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}

      {/* Hero Health Age Orb + Pace of Aging Gauge */}
      <section
        className="glass-card rounded-[7px] px-6 py-8"
        style={{
          backgroundImage: `radial-gradient(320px 180px at 50% 35%, color-mix(in oklab, ${accent} 18%, transparent), transparent 72%), var(--glass-card-bg)`,
        }}
      >
        <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-3">
          <div className="text-center sm:text-left">
            <div
              className="text-[28px] font-light tabular-nums tracking-[-0.02em]"
              style={{ color: accent }}
            >
              {Math.abs(summary.deltaYears).toFixed(1)}
            </div>
            <div className="mt-1 text-[11px] font-medium tracking-[0.08em] uppercase text-[var(--ink-secondary)]">
              {isYounger
                ? "Years younger"
                : isOlder
                  ? "Years older"
                  : "On chronological age"}
            </div>
          </div>

          <div className="flex justify-center">
            <div
              className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-2 shadow-lg"
              style={{
                borderColor: `color-mix(in oklab, ${accent} 65%, transparent)`,
                background: `radial-gradient(circle at 50% 42%, color-mix(in oklab, ${accent} 24%, var(--bg-surface)), var(--bg-canvas) 78%)`,
                boxShadow: `0 0 42px -10px color-mix(in oklab, ${accent} 45%, transparent)`,
              }}
            >
              <span className="text-[36px] font-light leading-none tabular-nums tracking-[-0.03em] text-[var(--ink-primary)]">
                {summary.healthAge.toFixed(1)}
              </span>
              <span className="mt-1.5 text-[11px] font-medium tracking-[0.1em] uppercase text-[var(--ink-secondary)]">
                Health Age
              </span>
            </div>
          </div>

          <div className="text-center sm:text-right">
            <div className="text-[28px] font-light tabular-nums tracking-[-0.02em] text-[var(--ink-primary)]">
              {summary.paceOfAging.toFixed(1)}×
            </div>
            <div className="mt-1 text-[11px] font-medium tracking-[0.08em] uppercase text-[var(--ink-secondary)]">
              Pace of aging
            </div>
          </div>
        </div>

        {/* Pace of Aging horizontal tick gauge (-1.0x -> 1.0x -> 3.0x) */}
        <div className="mx-auto mt-7 max-w-[560px]">
          <div className="flex items-end justify-between gap-[3px]">
            {Array.from({ length: totalTicks }).map((_, i) => {
              const dist = Math.abs(i - activeTickIdx);
              const isPointer = dist === 0;
              const isNear = dist <= 2;
              return (
                <span
                  key={i}
                  className="block w-[2px] rounded-full transition-all"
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
            <span>-1.0×</span>
            <span>1.0×</span>
            <span>3.0×</span>
          </div>
        </div>
      </section>

      {/* Trend View: Health Age Trend + Pace of Aging Trend */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="glass-card rounded-[7px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium text-[var(--ink-primary)]">
              Health Age trend
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                Health Age
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--ink-primary)]" />
                Chronological
              </span>
            </div>
          </div>

          <div className="mt-4 h-[220px] w-full">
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
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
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

        <div className="glass-card rounded-[7px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium text-[var(--ink-primary)]">
              Pace of aging trend
            </h2>
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              1.0× baseline
            </span>
          </div>

          <div className="mt-4 h-[220px] w-full">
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
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [`${v.toFixed(1)}×`, "Pace of aging"]}
                  labelFormatter={(l) => `Week of ${formatMonthLabel(String(l))}`}
                />
                <Line
                  type="monotone"
                  dataKey="paceOfAging"
                  name="Pace of aging"
                  stroke="#7c96d6"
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
      <div className="flex flex-wrap items-center justify-end gap-5 text-[12px] text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[var(--ink-primary)]">▼</span> 6-Month avg (Health Age)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[var(--ink-muted)]">▲</span> 30-Day avg (Pace of Aging)
        </span>
      </div>

      {/* Pillar 1: Sleep */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
          Sleep
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sleepMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>

      {/* Pillar 2: Strain */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
          Strain
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {strainMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>

      {/* Pillar 3: Fitness */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
          Fitness
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {fitnessMetrics.map((m) => (
            <SegmentedMetricCard key={m.key} metric={m} />
          ))}
        </div>
      </section>
    </div>
  );
}
