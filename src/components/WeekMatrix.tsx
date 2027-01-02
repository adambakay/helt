"use client";

import { Fragment, type CSSProperties } from "react";
import { Activity, BedDouble, Flame, Footprints, type LucideIcon } from "lucide-react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function weekday(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export interface WeekDay {
  date: string;
  recoveryPct: number | null;
  sleepHours: number | null;
  strain: number | null;
  steps: number | null;
}

interface MetricRow {
  key: string;
  label: string;
  unit?: string;
  icon: LucideIcon;
  iconColor: string;
  /** Value that fills the micro bar */
  full: number;
  read: (d: WeekDay) => number | null;
  format: (v: number) => string;
}

/**
 * The last seven days, one column each. Every column is a single button laid over its
 * cells: the button carries the whole day as its accessible name, the cells are visual.
 */
export function WeekMatrix({
  days,
  latestDate,
  todayDate,
  selectedDate,
  onSelectDate,
}: {
  days: WeekDay[];
  latestDate: string;
  todayDate: string | null;
  selectedDate: string;
  onSelectDate: (date: string) => void;
}) {
  if (days.length === 0) return null;

  const rows: MetricRow[] = [
    {
      key: "recovery",
      label: "Recovery",
      unit: "%",
      icon: Activity,
      iconColor: "var(--data-positive)",
      full: 100,
      read: (d) => d.recoveryPct,
      format: String,
    },
    {
      key: "sleep",
      label: "Sleep",
      unit: "h",
      icon: BedDouble,
      iconColor: "var(--data-sleep)",
      full: 9,
      read: (d) => d.sleepHours,
      format: (v) => v.toFixed(1),
    },
    {
      key: "strain",
      label: "Strain",
      icon: Flame,
      iconColor: "var(--data-strain)",
      full: 21,
      read: (d) => d.strain,
      format: (v) => v.toFixed(1),
    },
    {
      key: "steps",
      label: "Steps",
      icon: Footprints,
      iconColor: "var(--today)",
      full: Math.max(10000, ...days.map((d) => d.steps ?? 0)),
      read: (d) => d.steps,
      format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)),
    },
  ];

  return (
    <section aria-label="Your week" className="glass-card p-4 sm:p-5">
      <h2 className="card-title">Your week</h2>

      <div
        className="relative -mx-1 mt-3 grid grid-cols-[repeat(var(--days),minmax(0,1fr))] tabular-nums sm:mx-0 sm:grid-cols-[124px_repeat(var(--days),minmax(0,1fr))]"
        style={{ "--days": days.length } as CSSProperties}
      >
        {days.map((d, i) => {
          const summary = rows
            .map((r) => {
              const v = r.read(d);
              return `${r.label.toLowerCase()} ${v === null ? "no data" : `${v.toLocaleString("en-US")}${r.unit ?? ""}`}`;
            })
            .join(", ");
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={d.date === selectedDate}
              aria-label={`${weekday(d.date)} ${Number(d.date.slice(8))}${d.date === todayDate ? ", today" : ""}: ${summary}`}
              onClick={() => onSelectDate(d.date)}
              className={`week-day absolute inset-0 cursor-pointer rounded-[12px] [grid-column:var(--col)/span_1] sm:[grid-column:calc(var(--col)+1)/span_1] ${
                d.date === latestDate ? "week-day-today" : ""
              }`}
              style={{ "--col": i + 1 } as CSSProperties}
            />
          );
        })}

        <span className="hidden sm:block" />
        {days.map((d) => (
          <span
            key={d.date}
            aria-hidden="true"
            className={`pointer-events-none relative px-1 pb-1 pt-2.5 text-[11px] leading-tight sm:px-3 sm:text-[12px] ${
              d.date === latestDate
                ? "font-medium text-[var(--today-ink)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            {weekday(d.date)}{" "}
            <span className="max-sm:block">{Number(d.date.slice(8))}</span>
          </span>
        ))}

        {rows.map((row) => {
          const Icon = row.icon;
          return (
          <Fragment key={row.key}>
            <span
              aria-hidden="true"
              className="pointer-events-none relative col-span-full flex items-center gap-2 self-center px-1 pt-2 text-[11px] text-[var(--ink-secondary)] sm:col-span-1 sm:px-0 sm:pt-0 sm:text-[13px]"
            >
              <Icon
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.8}
                style={{ color: row.iconColor }}
              />
              <span>
                {row.label}
                {row.unit && <span className="text-[var(--ink-muted)]"> {row.unit}</span>}
              </span>
            </span>
            {days.map((d) => {
              const v = row.read(d);
              return (
                <span
                  key={d.date}
                  aria-hidden="true"
                  className="pointer-events-none relative block min-w-0 px-1 py-1 sm:px-3 sm:py-2"
                >
                  <span className="block text-[12px] leading-tight text-[var(--ink-primary)] sm:text-[15px]">
                    {v === null ? "–" : row.format(v)}
                  </span>
                  <span
                    className="mt-1.5 block h-[3px] rounded-full"
                    style={{
                      width: `${v === null ? 0 : Math.max(6, Math.min(100, (v / row.full) * 100)).toFixed(1)}%`,
                      backgroundColor: d.date === latestDate ? "var(--today)" : "var(--bar-idle)",
                    }}
                  />
                </span>
              );
            })}
          </Fragment>
          );
        })}
        <span aria-hidden="true" className="col-span-full h-1.5" />
      </div>
    </section>
  );
}
