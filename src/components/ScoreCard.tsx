"use client";

import { ArrowDown, ArrowUp } from "lucide-react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-14" → "14 Oct". String maths only, so server and browser always agree. */
export function formatDayMonth(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export interface SparkDay {
  date: string;
  value: number | null;
}

/**
 * Fourteen days as bars. The dashed line is the average of the days shown, labelled in
 * its own gutter so it never sits on a bar. The last day is the one being viewed.
 */
export function DayBars({
  days,
  todayDate,
  average,
  averageLabel,
  band,
  max: maxHint = 0,
}: {
  days: SparkDay[];
  /** The reader's calendar day, known only after mount; null until then. */
  todayDate: string | null;
  average: number | null;
  averageLabel: string;
  /** Recommended range for the day being viewed, so it fades out towards older days. */
  band?: { min: number; max: number };
  max?: number;
}) {
  if (days.length === 0) return null;
  const max = Math.max(maxHint, band?.max ?? 0, ...days.map((d) => d.value ?? 0), 1) * 1.04;
  const pct = (v: number) => `${((v / max) * 100).toFixed(2)}%`;
  const last = days[days.length - 1];

  return (
    <span aria-hidden="true" className="block tabular-nums">
      <span className="relative block h-[72px]">
        {band && (
          <span
            className="absolute left-0 right-[46px] border-y border-[var(--data-strain)]"
            style={{
              bottom: pct(band.min),
              height: pct(band.max - band.min),
              backgroundColor: "color-mix(in oklab, var(--data-strain) 20%, transparent)",
              maskImage: "linear-gradient(to left, black 12%, transparent 88%)",
            }}
          />
        )}

        <span className="absolute inset-y-0 left-0 right-[46px] flex items-end gap-[3px] lg:gap-1.5">
          {days.map((d, i) => (
            <span
              key={d.date}
              title={`${formatDayMonth(d.date)}: ${d.value ?? "no data"}`}
              className="min-w-0 flex-1 rounded-t-[3px]"
              style={{
                height: d.value !== null ? pct(d.value) : 2,
                minHeight: 2,
                backgroundColor: i === days.length - 1 ? "var(--today)" : "var(--bar-idle)",
                boxShadow:
                  i === days.length - 1
                    ? "inset 0 0 0 1px color-mix(in oklab, var(--today-ink) 45%, transparent)"
                    : undefined,
              }}
            />
          ))}
        </span>

        {average !== null && (
          <span
            className="absolute inset-x-0 flex translate-y-1/2 items-center gap-1.5"
            style={{ bottom: pct(average) }}
          >
            <span className="h-0 flex-1 border-t border-dashed border-[var(--ink-muted)]" />
            <span className="w-10 text-[11px] leading-none text-[var(--ink-secondary)]">
              {averageLabel}
            </span>
          </span>
        )}
      </span>
      <span className="mr-[46px] mt-2 flex items-center justify-between text-[11px] leading-none text-[var(--ink-muted)]">
        <span>{formatDayMonth(days[0].date)}</span>
        <span className="text-[var(--ink-secondary)]">
          {last.date === todayDate ? "Today" : formatDayMonth(last.date)}
        </span>
      </span>
    </span>
  );
}

/** Change against the 7-day average. Under 3% counts as steady. */
function DeltaBadge({ value, average }: { value: number | null; average: number | null }) {
  if (value === null || average === null || average === 0) return null;
  const change = Math.round(((value - average) / average) * 100);
  if (Math.abs(change) < 3) return <span className="badge">Steady</span>;
  const Arrow = change > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="badge" title="Against the 7-day average">
      <Arrow className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
      {Math.abs(change)}%
    </span>
  );
}

/** Overview hero card: one number, its change, and the two weeks behind it. */
export function ScoreCard({
  label,
  value,
  unit,
  average7d,
  statusColor,
  days,
  todayDate,
  target,
  max,
  anchor = false,
  sheen,
  active,
  onClick,
}: {
  label: string;
  value: number | null;
  unit: string;
  average7d: number | null;
  statusColor: string;
  days: SparkDay[];
  /** The reader's calendar day, known only after mount; null until then. */
  todayDate: string | null;
  target?: { min: number; max: number };
  max?: number;
  anchor?: boolean;
  sheen?: string;
  active: boolean;
  onClick: () => void;
}) {
  const shown = days.map((d) => d.value).filter((v): v is number => v !== null);
  const avg14 = shown.length > 0 ? shown.reduce((s, v) => s + v, 0) / shown.length : null;
  const avgText = avg14 === null ? "" : unit === "%" ? String(Math.round(avg14)) : avg14.toFixed(1);
  const shownValue = value === null ? "—" : unit === "%" ? String(value) : value.toFixed(1);
  const averageText =
    average7d === null ? "" : unit === "%" ? `${average7d}%` : average7d.toFixed(1);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      aria-haspopup="dialog"
      aria-label={[
        value === null ? `${label}: no data` : `${label} ${shownValue} ${unit}`,
        average7d !== null ? `7d avg ${averageText}` : null,
        target ? `target ${target.min} to ${target.max}` : null,
        "show breakdown",
      ]
        .filter(Boolean)
        .join(", ")}
      className={`glass-card glass-card-interactive btn-tactile flex min-w-0 flex-col justify-start p-4 text-left lg:p-5 ${
        anchor ? "anchor-card" : ""
      }`}
      style={sheen ? ({ "--sheen": sheen } as React.CSSProperties) : undefined}
    >
      <span className="flex min-h-6 items-center justify-between gap-2">
        <span className="card-title inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-[3px]"
            style={{ backgroundColor: statusColor }}
          />
          {label}
        </span>
        <DeltaBadge value={value} average={average7d} />
      </span>

      <span className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 tabular-nums">
        <span className="inline-flex items-baseline gap-1">
          <span className="kpi kpi-hero">{shownValue}</span>
          <span className="kpi-unit">{unit}</span>
        </span>
        {average7d !== null && (
          <span className="text-[12px] text-[var(--ink-muted)]">
            7d avg {averageText}
          </span>
        )}
      </span>

      <span className="mt-auto block pt-5">
        <DayBars
          days={days}
          todayDate={todayDate}
          average={avg14}
          averageLabel={`avg ${avgText}`}
          band={target}
          max={max}
        />
      </span>
    </button>
  );
}
