"use client";

import { useMemo, type CSSProperties } from "react";
import { BaselineTrendChart } from "@/components/BaselineTrendChart";
import { ALERT_PLATE, ALERT_PLATE_BADGE, CardTitle } from "@/components/CardTitle";
import { PageHeader } from "@/components/PageHeader";
import { TimeRangeTabs } from "@/components/TimeRangeTabs";
import { useTimeRange } from "@/components/TimeRangeProvider";
import { buildRollingSeries, computeEarlyWarningStatus, filterByRange } from "@/lib/analytics";
import {
  computePersonalRecoveryDrivers,
} from "@/lib/ml-engine";
import type {
  DailyVital,
  UserHealthStatusKind,
  Workout,
} from "@/types/health";

export function HealthChartsView({
  initialVitals,
  initialWorkouts = [],
}: {
  initialVitals: DailyVital[];
  initialWorkouts?: Workout[];
  userStatusKind?: UserHealthStatusKind;
}) {
  const { range } = useTimeRange();

  const recoveryDrivers = useMemo(
    () => computePersonalRecoveryDrivers(initialVitals, initialWorkouts),
    [initialVitals, initialWorkouts],
  );

  const earlyWarning = useMemo(
    () => computeEarlyWarningStatus(initialVitals),
    [initialVitals],
  );
  // Same trigger as the Overnight Vitals card on Overview, which links here.
  const hasAlert =
    earlyWarning.alertLevel !== "normal" ||
    earlyWarning.nightSignalStatus !== "clear" ||
    earlyWarning.outlierCount > 0;
  const nights = earlyWarning.consecutiveElevatedRhrNights;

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
    <div className="space-y-4">
      <PageHeader title="Health">
        <TimeRangeTabs />
      </PageHeader>

      {/* Overnight alert plate: only while a vital is outside its personal range */}
      {hasAlert && (
        <section aria-label="Overnight vitals alert" className={`glass-card ${ALERT_PLATE} p-4 sm:p-5`}>
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <CardTitle pip="var(--cream)">Overnight vitals</CardTitle>
            <span className={`${ALERT_PLATE_BADGE} tabular-nums`}>
              {earlyWarning.nightSignalStatus !== "clear"
                ? `${nights} ${nights === 1 ? "night" : "nights"} RHR ↑`
                : earlyWarning.outlierCount > 0
                  ? `${earlyWarning.outlierCount} outside 60d`
                  : "HRV suppressed"}
            </span>
          </div>
          <p className="mt-2 text-[12px] text-[var(--ink-secondary)]">
            {earlyWarning.nightSignalStatus === "alert"
              ? "Illness warning · sustained RHR elevation"
              : earlyWarning.nightSignalStatus === "watch"
                ? "Resting heart rate up last night"
                : earlyWarning.outlierCount > 0
                  ? "Outside personal 60d baseline"
                  : "7-day HRV below your normal range"}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums sm:grid-cols-5">
            {earlyWarning.outliers.map((o) => (
              <div key={o.key} className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] leading-snug text-[var(--ink-secondary)]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: o.isOutlier ? "var(--solar)" : "var(--ink-muted)",
                    }}
                  />
                  {o.label}
                  {o.isOutlier && <span className="sr-only"> (outside range)</span>}
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="stat">
                    {o.latest === null
                      ? "—"
                      : o.key === "temp"
                        ? `${o.latest >= 0 ? "+" : ""}${o.latest.toFixed(1)}`
                        : Number.isInteger(o.latest)
                          ? String(o.latest)
                          : o.latest.toFixed(1)}
                  </span>
                  <span className="text-[11px] text-[var(--ink-secondary)]">{o.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Personal Recovery Drivers (Bayesian Ridge Regression) */}
      <section
        aria-label="Personal recovery drivers"
        className="glass-card anchor-card p-4 sm:p-5"
        style={{ "--sheen": "var(--solar)" } as CSSProperties}
      >
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <CardTitle pip="var(--solar)">Personal recovery drivers</CardTitle>
          <span className="badge tabular-nums">
            {stageLabel(recoveryDrivers.stage)} · {recoveryDrivers.sampleDays}d
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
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
              <div key={d.key} className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[var(--ink-secondary)]">{d.label}</span>
                  <span className="font-medium tabular-nums" style={{ color }}>
                    {sign}
                    {d.impactPctPerSd.toFixed(1)}%
                  </span>
                </div>
                <div className="meter">
                  <div
                    style={{ width: `${barPct}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BaselineTrendChart
          title="HRV (RMSSD)"
          unit="ms"
          color="var(--accent-olive)"
          data={hrvSeries}
          height={240}
        />
        <BaselineTrendChart
          title="Resting heart rate"
          unit="bpm"
          color="var(--data-heart)"
          data={rhrSeries}
          height={240}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <BaselineTrendChart
          title="Skin temperature"
          unit="°C"
          color="var(--accent-mustard)"
          data={tempSeries}
          height={200}
          domain={[-1, 1.5]}
        />
        <BaselineTrendChart
          title="Respiratory rate"
          unit="rpm"
          color="var(--chart-4)"
          data={respSeries}
          height={200}
        />
        <BaselineTrendChart
          title="Blood oxygen (SpO2)"
          unit="%"
          color="var(--data-strain)"
          data={spo2Series}
          height={200}
          domain={[93, 100]}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BaselineTrendChart
          title="Steps"
          unit="steps"
          color="var(--chart-steps)"
          data={stepsSeries}
          height={240}
        />
        <BaselineTrendChart
          title="Weight"
          unit="kg"
          color="var(--chart-3)"
          data={weightSeries}
          height={240}
        />
      </section>
    </div>
  );
}
