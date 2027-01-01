"use client";

import { useMemo } from "react";
import { BaselineTrendChart } from "@/components/BaselineTrendChart";
import { useTimeRange } from "@/components/TimeRangeProvider";
import { buildRollingSeries, filterByRange } from "@/lib/analytics";
import {
  computePersonalRecoveryDrivers,
} from "@/lib/ml-engine";
import type {
  DailyVital,
  TimeRangeKey,
  UserHealthStatusKind,
  Workout,
} from "@/types/health";

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "180d", label: "180D" },
  { key: "all", label: "ALL" },
];

export function HealthChartsView({
  initialVitals,
  initialWorkouts = [],
}: {
  initialVitals: DailyVital[];
  initialWorkouts?: Workout[];
  userStatusKind?: UserHealthStatusKind;
}) {
  const { range, setRange } = useTimeRange();

  const recoveryDrivers = useMemo(
    () => computePersonalRecoveryDrivers(initialVitals, initialWorkouts),
    [initialVitals, initialWorkouts],
  );

  const fullHrv = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.hrvRmssdMs),
    [initialVitals],
  );
  const fullRhr = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.restingHrBpm),
    [initialVitals],
  );
  const fullResp = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.respiratoryRateRpm),
    [initialVitals],
  );
  const fullSpo2 = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.spo2Pct),
    [initialVitals],
  );
  const fullTemp = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.skinTempDeltaC),
    [initialVitals],
  );
  const fullSteps = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.steps),
    [initialVitals],
  );
  const fullWeight = useMemo(
    () => buildRollingSeries(initialVitals, (v) => v.weightKg ?? null),
    [initialVitals],
  );

  const visibleVitals = useMemo(
    () => filterByRange(initialVitals, range),
    [initialVitals, range],
  );
  const visibleDates = useMemo(
    () => new Set(visibleVitals.map((v) => v.date)),
    [visibleVitals],
  );

  const hrvSeries = useMemo(
    () => fullHrv.filter((p) => visibleDates.has(p.date)),
    [fullHrv, visibleDates],
  );
  const rhrSeries = useMemo(
    () => fullRhr.filter((p) => visibleDates.has(p.date)),
    [fullRhr, visibleDates],
  );
  const respSeries = useMemo(
    () => fullResp.filter((p) => visibleDates.has(p.date)),
    [fullResp, visibleDates],
  );
  const spo2Series = useMemo(
    () => fullSpo2.filter((p) => visibleDates.has(p.date)),
    [fullSpo2, visibleDates],
  );
  const tempSeries = useMemo(
    () => fullTemp.filter((p) => visibleDates.has(p.date)),
    [fullTemp, visibleDates],
  );
  const stepsSeries = useMemo(
    () => fullSteps.filter((p) => visibleDates.has(p.date)),
    [fullSteps, visibleDates],
  );
  const weightSeries = useMemo(
    () => fullWeight.filter((p) => visibleDates.has(p.date)),
    [fullWeight, visibleDates],
  );

  const stageLabel = (s: "learning" | "calibrating" | "personalized") =>
    s === "personalized" ? "Personalized" : s === "calibrating" ? "Calibrating" : "Learning";

  const maxAbsDriver = Math.max(
    4,
    ...recoveryDrivers.drivers.map((d) => Math.abs(d.impactPctPerSd)),
  );

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
          Health
        </h1>

        <div
          role="group"
          aria-label="Time range"
          className="glass-pill-track inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full p-1"
        >
          {RANGES.map((r) => {
            const active = range === r.key;
            return (
              <button
                key={r.key}
                type="button"
                aria-pressed={active}
                onClick={() => setRange(r.key)}
                className={`btn-tactile rounded-full px-3.5 py-1.5 text-[12px] font-medium ${
                  active
                    ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Personal Recovery Drivers (Bayesian Ridge Regression) */}
      <section aria-label="Personal recovery drivers" className="glass-card rounded-[7px] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium text-[var(--ink-primary)]">
            Personal recovery drivers
          </h2>
          <span className="rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
            {stageLabel(recoveryDrivers.stage)} · {recoveryDrivers.sampleDays}d
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
          {recoveryDrivers.drivers.map((d) => {
            const barPct = Math.min(100, (Math.abs(d.impactPctPerSd) / maxAbsDriver) * 100);
            const color =
              d.direction === "positive"
                ? "var(--accent-olive)"
                : d.direction === "negative"
                  ? "var(--accent-danger)"
                  : "var(--ink-muted)";
            const sign = d.impactPctPerSd > 0 ? "+" : "";
            return (
              <div key={d.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[var(--ink-secondary)]">{d.label}</span>
                  <span className="font-medium tabular-nums" style={{ color }}>
                    {sign}
                    {d.impactPctPerSd.toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${barPct}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <BaselineTrendChart
          title="HRV (RMSSD)"
          unit="ms"
          color="var(--accent-olive)"
          data={hrvSeries}
          height={250}
        />
        <BaselineTrendChart
          title="Resting heart rate"
          unit="bpm"
          color="var(--ink-primary)"
          data={rhrSeries}
          height={250}
        />
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <BaselineTrendChart
          title="Skin temperature"
          unit="°C"
          color="var(--accent-mustard)"
          data={tempSeries}
          height={195}
          domain={[-1, 1.5]}
        />
        <BaselineTrendChart
          title="Respiratory rate"
          unit="rpm"
          color="var(--ink-primary)"
          data={respSeries}
          height={195}
        />
        <BaselineTrendChart
          title="Blood oxygen (SpO2)"
          unit="%"
          color="var(--accent-olive)"
          data={spo2Series}
          height={195}
          domain={[93, 100]}
        />
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <BaselineTrendChart
          title="Steps"
          unit="steps"
          color="var(--chart-steps)"
          data={stepsSeries}
          height={210}
        />
        <BaselineTrendChart
          title="Weight"
          unit="kg"
          color="var(--ink-primary)"
          data={weightSeries}
          height={210}
        />
      </section>
    </div>
  );
}
