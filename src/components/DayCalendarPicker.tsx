"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseDateParts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: m - 1, d };
}

function toIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function shiftDate(iso: string, deltaDays: number): string {
  const { y, m, d } = parseDateParts(iso);
  const dt = new Date(Date.UTC(y, m, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatMonthDay(iso: string): string {
  const { m, d } = parseDateParts(iso);
  return `${MONTHS[m].slice(0, 3)} ${d}`;
}

function formatShortDate(iso: string, latestDate: string): string {
  const label = formatMonthDay(iso);
  return iso === latestDate ? `Latest · ${label}` : label;
}

export interface DayScoreDot {
  recoveryPct: number | null;
  hasData: boolean;
}

export function DayCalendarPicker({
  selectedDate,
  latestDate,
  earliestDate,
  onSelectDate,
  dayDots,
}: {
  selectedDate: string;
  latestDate: string;
  earliestDate: string;
  onSelectDate: (date: string) => void;
  dayDots: Map<string, DayScoreDot>;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const initialParts = parseDateParts(selectedDate);
  const [viewYear, setViewYear] = useState(initialParts.y);
  const [viewMonth, setViewMonth] = useState(initialParts.m);

  useEffect(() => {
    const p = parseDateParts(selectedDate);
    setViewYear(p.y);
    setViewMonth(p.m);
  }, [selectedDate]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth, 1));
    // Convert Sunday=0..Saturday=6 to Monday=0..Sunday=6
    const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: ({ iso: string; day: number } | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const isLatest = selectedDate >= latestDate;
  const isEarliest = selectedDate <= earliestDate;

  const stepMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth());
  };

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0 items-center gap-1">
      {/* Phone: icon trigger; a past date shows beside it (a dot on the narrowest screens) */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Choose date, showing ${formatShortDate(selectedDate, latestDate)}`}
        className={`btn-tactile glass-pill-track relative inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full text-[var(--ink-primary)] sm:hidden ${
          isLatest ? "" : "min-[360px]:px-3"
        }`}
      >
        <Calendar className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.7} />
        {!isLatest && (
          <>
            <span className="hidden whitespace-nowrap text-[11px] font-medium tabular-nums min-[360px]:inline">
              {formatMonthDay(selectedDate)}
            </span>
            <span
              className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--ink-primary)] min-[360px]:hidden"
              aria-hidden="true"
            />
          </>
        )}
      </button>

      <div className="glass-pill-track hidden items-center rounded-full p-1 sm:inline-flex">
        <button
          type="button"
          disabled={isEarliest}
          onClick={() => onSelectDate(shiftDate(selectedDate, -1))}
          aria-label="Previous day"
          className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Choose date, showing ${formatShortDate(selectedDate, latestDate)}`}
          className="btn-tactile inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium tabular-nums text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
        >
          <Calendar className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.7} />
          <span>{formatShortDate(selectedDate, latestDate)}</span>
        </button>

        <button
          type="button"
          disabled={isLatest}
          onClick={() => onSelectDate(shiftDate(selectedDate, 1))}
          aria-label="Next day"
          className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>

      {!isLatest && (
        <button
          type="button"
          onClick={() => onSelectDate(latestDate)}
          className="btn-tactile hidden rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-2.5 py-1.5 sm:block text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          Today
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Calendar"
          className="glass-popover absolute right-0 top-[calc(100%+8px)] z-50 w-[min(320px,calc(100vw-32px))] origin-top-right rounded-[10px] p-4 sm:w-[290px]"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Previous month"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)] hover:text-[var(--ink-primary)]"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <span className="text-[13px] font-medium text-[var(--ink-primary)]">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Next month"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)] hover:text-[var(--ink-primary)]"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>

          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[var(--ink-muted)]">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} className="h-9 sm:h-8" />;
              const isSelected = cell.iso === selectedDate;
              const isFuture = cell.iso > latestDate;
              const dot = dayDots.get(cell.iso);
              const dotColor =
                dot?.recoveryPct !== null && dot?.recoveryPct !== undefined
                  ? dot.recoveryPct >= 67
                    ? "var(--accent-olive)"
                    : dot.recoveryPct >= 34
                      ? "var(--accent-mustard)"
                      : "var(--accent-danger)"
                  : dot?.hasData
                    ? "var(--ink-muted)"
                    : null;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isFuture}
                  onClick={() => {
                    onSelectDate(cell.iso);
                    setOpen(false);
                  }}
                  className={`btn-tactile relative flex h-9 flex-col sm:h-8 items-center justify-center rounded-[4px] text-[12px] tabular-nums transition-colors ${
                    isSelected
                      ? "bg-[var(--cta-bg)] font-medium text-[var(--cta-text)]"
                      : isFuture
                        ? "cursor-not-allowed text-[var(--ink-muted)] opacity-30"
                        : dot?.hasData
                          ? "text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]"
                          : "text-[var(--ink-muted)] hover:bg-[var(--bg-cream)]"
                  }`}
                >
                  <span className="leading-none">{cell.day}</span>
                  {dotColor && (
                    <span
                      className="mt-0.5 h-1 w-1 rounded-full"
                      style={{
                        backgroundColor: isSelected ? "currentColor" : dotColor,
                      }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Phone: day stepping lives here because the header only has the icon */}
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-line)] pt-3 text-[12px] font-medium text-[var(--ink-primary)] sm:hidden">
            <button
              type="button"
              disabled={isEarliest}
              onClick={() => onSelectDate(shiftDate(selectedDate, -1))}
              className="btn-tactile inline-flex h-10 items-center justify-center gap-1 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] pr-1 disabled:opacity-30"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              Prev day
            </button>
            <button
              type="button"
              disabled={isLatest}
              onClick={() => {
                onSelectDate(latestDate);
                setOpen(false);
              }}
              className="btn-tactile inline-flex h-10 items-center justify-center rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] disabled:opacity-30"
            >
              Today
            </button>
            <button
              type="button"
              disabled={isLatest}
              onClick={() => onSelectDate(shiftDate(selectedDate, 1))}
              className="btn-tactile inline-flex h-10 items-center justify-center gap-1 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] pl-1 disabled:opacity-30"
            >
              Next day
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
