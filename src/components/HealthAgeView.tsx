"use client";

import { useMemo, useState, type CSSProperties } from "react";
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
import { CardTitle } from "@/components/CardTitle";
import { CHART_TOOLTIP } from "@/components/chart-theme";
import { SlidersHorizontal } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  computeHealthAge,
  round1,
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

/** Years a factor adds (+) or removes (−) from Health Age. */
function YearsBadge({
  years,
  status,
}: {
  years: number;
  status: HealthAgeMetricDetail["status"];
}) {
  return (
    <span
      className={`badge tabular-nums ${
        status === "younger" ? "badge-positive" : status === "older" ? "badge-warning" : ""
      }`}
    >
      {years > 0 ? "+" : ""}
      {years.toFixed(1)} yrs
    </span>
  );
}

function FactorSection({
  title,
  pip,
  metrics,
  gridClassName,
}: {
  title: string;
  pip: string;
  metrics: HealthAgeMetricDetail[];
  gridClassName: string;
}) {
  const years = round1(metrics.reduce((sum, m) => sum + m.deltaYears, 0));
  return (
    <section className="space-y-3">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <CardTitle pip={pip} variant="section-title">{title}</CardTitle>
        <YearsBadge
          years={years}
          status={years <= -0.1 ? "younger" : years >= 0.1 ? "older" : "neutral"}
        />
      </div>
      <div className={`grid grid-cols-1 gap-4 ${gridClassName}`}>
        {metrics.map((m) => (
          <SegmentedMetricCard key={m.key} metric={m} pip={pip} />
        ))}
      </div>
    </section>
  );
}

function SegmentedMetricCard({ metric, pip }: { metric: HealthAgeMetricDetail; pip: string }) {
  const segments = 10;
  const toPct = (val: number | null) => {
    if (val === null) return null;
    const raw = (val - metric.min) / Math.max(0.0001, metric.max - metric.min);
    return Math.max(2, Math.min(98, raw * 100));
  };

  const pct6m = toPct(metric.avg6m);
  const pct30d = toPct(metric.avg30d);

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
          <CardTitle as="h3" pip={pip}>{metric.label}</CardTitle>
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

        <YearsBadge years={metric.deltaYears} status={metric.status} />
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
                className="h-1.5 rounded-full transition-opacity"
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

  // Pace of Aging normalized position (-1.0x to 3.0x)
  const paceNorm = (summary.paceOfAging - -1.0) / 4.0;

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

      {/* Hero Health Age Biometric Dial + Flanking Metrics + Pace Gauge */}
      <section
        className="glass-card anchor-card p-5 sm:px-8 sm:py-8"
        style={{ "--sheen": accent } as CSSProperties}
      >
        <div className="mx-auto max-w-[560px]">
          <div className="grid grid-cols-2 items-center gap-x-4 gap-y-5 sm:grid-cols-[1fr_auto_1fr] sm:gap-x-7">
            {/* Left metric: Years younger/older — right-aligned next to the dial on desktop */}
            <div className="order-2 border-r border-[var(--border-subtle)] pr-4 text-right sm:order-1 sm:border-r-0 sm:pr-0">
              <div className="flex items-center justify-end gap-3">
                <div>
                  <div
                    className="kpi tabular-nums leading-none"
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
                <span
                  aria-hidden="true"
                  className="hidden h-px w-5 shrink-0 sm:block"
                  style={{ backgroundColor: "var(--border-strong)" }}
                />
              </div>
            </div>

            {/* Centerpiece: Precision Biometric Health Age Dial */}
            <div className="order-1 col-span-2 flex justify-center sm:order-2 sm:col-span-1">
              {(() => {
                const size = 168;
                const cx = size / 2;
                const cy = size / 2;
                const ringR = 68;
                const circumference = 2 * Math.PI * ringR;
                // Map deltaYears (-12 younger -> +8 older) into a clean 18%–92% arc
                const vitalityRatio = Math.max(
                  0.18,
                  Math.min(0.92, 0.55 - summary.deltaYears / 24),
                );
                const dashOffset = circumference * (1 - vitalityRatio);
                const dialTicks = 48;

                return (
                  <div className="relative flex h-[168px] w-[168px] items-center justify-center">
                    <svg
                      width={size}
                      height={size}
                      viewBox={`0 0 ${size} ${size}`}
                      aria-hidden="true"
                      className="absolute inset-0"
                    >
                      {/* Radial chronometer ticks */}
                      {Array.from({ length: dialTicks }).map((_, i) => {
                        const angle = (i / dialTicks) * 2 * Math.PI - Math.PI / 2;
                        const major = i % 4 === 0;
                        const rOuter = 81;
                        const rInner = major ? 75.5 : 77.5;
                        const x1 = Number((cx + rInner * Math.cos(angle)).toFixed(2));
                        const y1 = Number((cy + rInner * Math.sin(angle)).toFixed(2));
                        const x2 = Number((cx + rOuter * Math.cos(angle)).toFixed(2));
                        const y2 = Number((cy + rOuter * Math.sin(angle)).toFixed(2));
                        return (
                          <line
                            key={i}
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke="var(--ink-muted)"
                            strokeWidth={major ? 1.25 : 0.85}
                            strokeOpacity={major ? 0.55 : 0.25}
                            strokeLinecap="round"
                          />
                        );
                      })}
                      {/* Track ring — transparent interior so card atmosphere shows through */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={ringR}
                        fill="none"
                        stroke="var(--border-line)"
                        strokeWidth={4}
                      />
                      {/* Active vitality arc */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={ringR}
                        fill="none"
                        stroke={accent}
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeDasharray={circumference.toFixed(2)}
                        strokeDashoffset={dashOffset.toFixed(2)}
                        transform={`rotate(-90 ${cx} ${cy})`}
                      />
                      {/* Subtle inner hairline ring */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={59}
                        fill="none"
                        stroke="var(--border-subtle)"
                        strokeWidth={1}
                      />
                    </svg>

                    <div className="relative z-10 flex flex-col items-center text-center">
                      <span className="kpi tabular-nums leading-none">
                        {summary.healthAge.toFixed(1)}
                      </span>
                      <span className="card-label mt-1.5">
                        Health Age
                      </span>
                      <span className="meta mt-0.5 tabular-nums">
                        vs {profile.chronologicalAge.toFixed(1)}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Right metric: Pace of aging — left-aligned next to the dial on desktop */}
            <div className="order-3 pl-4 text-left sm:pl-0">
              <div className="flex items-center justify-start gap-3">
                <span
                  aria-hidden="true"
                  className="hidden h-px w-5 shrink-0 sm:block"
                  style={{ backgroundColor: "var(--border-strong)" }}
                />
                <div>
                  <div className="kpi tabular-nums leading-none">
                    {summary.paceOfAging.toFixed(1)}×
                  </div>
                  <div className="card-label mt-2">
                    Pace of aging
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pace of Aging spectrum bar (-1.0x -> 3.0x), clean & label-free */}
          <div className="mx-auto mt-8 w-full max-w-[640px]">
            <div
              role="meter"
              aria-label="Pace of aging"
              aria-valuemin={-1}
              aria-valuemax={3}
              aria-valuenow={Number(summary.paceOfAging.toFixed(2))}
              className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full opacity-90"
                style={{
                  background:
                    "linear-gradient(90deg, var(--cobalt) 0%, var(--data-positive) 42%, var(--solar) 74%, var(--vermilion) 100%)",
                }}
              />
              <span
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-[var(--ink-primary)] shadow-[0_0_8px_rgba(0,0,0,0.65)]"
                style={{ left: `${(Math.max(0.02, Math.min(0.98, paceNorm)) * 100).toFixed(1)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Trend View: Health Age Trend + Pace of Aging Trend */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card p-4 sm:p-5">
          <div className="space-y-1.5">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip={accent}>Health Age trend</CardTitle>
              <span
                className={`badge tabular-nums ${
                  isYounger ? "badge-positive" : isOlder ? "badge-warning" : ""
                }`}
              >
                {isYounger || isOlder
                  ? `${Math.abs(summary.deltaYears).toFixed(1)} yrs ${isYounger ? "younger" : "older"}`
                  : "On age"}
              </span>
            </div>
            <div className="legend">
              <span>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                Health Age
              </span>
              <span>
                <span className="h-0 w-3.5 border-t-2 border-dashed border-[var(--ink-muted)]" />
                Chronological
              </span>
            </div>
          </div>

          <div className="mt-4 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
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
                  {...CHART_TOOLTIP}
                  labelFormatter={(l) => `Week of ${formatMonthLabel(String(l))}`}
                />
                <Line
                  type="monotone"
                  dataKey="chronologicalAge"
                  name="Chronological age"
                  stroke="var(--ink-muted)"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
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
          <div className="space-y-1.5">
            <div className="flex min-h-6 items-center justify-between gap-2">
              <CardTitle pip="var(--cobalt)">Pace of aging trend</CardTitle>
              <span className="badge tabular-nums">Now {summary.paceOfAging.toFixed(1)}×</span>
            </div>
            <div className="legend">
              <span>
                <span className="h-0 w-3.5 border-t-2 border-dashed border-[var(--ink-muted)]" />
                1.0× baseline
              </span>
            </div>
          </div>

          <div className="mt-4 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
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
                <ReferenceLine y={1} stroke="var(--ink-muted)" strokeDasharray="4 4" />
                <Tooltip
                  {...CHART_TOOLTIP}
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

      <FactorSection
        title="Sleep"
        pip="var(--cobalt)"
        metrics={sleepMetrics}
        gridClassName="sm:grid-cols-2"
      />
      <FactorSection
        title="Strain"
        pip="var(--solar)"
        metrics={strainMetrics}
        gridClassName="sm:grid-cols-2 lg:grid-cols-4"
      />
      <FactorSection
        title="Fitness"
        pip="var(--accent-olive)"
        metrics={fitnessMetrics}
        gridClassName="sm:grid-cols-3"
      />
    </div>
  );
}
