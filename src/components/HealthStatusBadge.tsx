"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { UserHealthStatus, UserHealthStatusKind } from "@/types/health";

const STATUS_META: Record<
  UserHealthStatusKind,
  { label: string; color: string; bgSoft: string }
> = {
  active: {
    label: "Active",
    color: "var(--accent-olive)",
    bgSoft: "color-mix(in oklab, var(--accent-olive) 14%, transparent)",
  },
  sick: {
    label: "Sick",
    color: "var(--accent-mustard)",
    bgSoft: "color-mix(in oklab, var(--accent-mustard) 16%, transparent)",
  },
  injured: {
    label: "Injured",
    color: "var(--accent-danger)",
    bgSoft: "color-mix(in oklab, var(--accent-danger) 16%, transparent)",
  },
  on_break: {
    label: "On Break",
    color: "#5fa8ff",
    bgSoft: "color-mix(in oklab, #5fa8ff 16%, transparent)",
  },
};

const STATUS_ORDER: UserHealthStatusKind[] = ["active", "sick", "injured", "on_break"];

function addDaysIso(days: number): string {
  const dt = new Date(Date.now() + days * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function formatExpiryShort(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function HealthStatusBadge({
  initialStatus,
}: {
  initialStatus: UserHealthStatus;
}) {
  const [current, setCurrent] = useState<UserHealthStatus>(initialStatus);
  const [open, setOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<UserHealthStatusKind>(initialStatus.status);
  const [draftExpiry, setDraftExpiry] = useState<string>(initialStatus.expiresAt ?? "");
  const [draftNote, setDraftNote] = useState<string>(initialStatus.note ?? "");
  const [saving, setSaving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrent(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (!open) return;
    setDraftStatus(current.status);
    setDraftExpiry(current.expiresAt ?? "");
    setDraftNote(current.note ?? "");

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
  }, [open, current]);

  async function save(
    nextStatus: UserHealthStatusKind,
    nextExpiry: string | null,
    nextNote: string | null,
  ) {
    setSaving(true);
    try {
      const res = await fetch("/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          expiresAt: nextStatus === "active" ? null : nextExpiry || null,
          note: nextStatus === "active" ? null : nextNote || null,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as UserHealthStatus;
        setCurrent(updated);
        setOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }

  const meta = STATUS_META[current.status];
  const minDate = addDaysIso(1);

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Training status"
        className="btn-tactile inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-line)] px-3 py-1 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
        style={{ backgroundColor: meta.bgSoft }}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: meta.color }}
          aria-hidden="true"
        />
        <span>{meta.label}</span>
        {current.status !== "active" && current.expiresAt && (
          <span className="hidden text-[11px] font-normal text-[var(--ink-secondary)] sm:inline">
            until {formatExpiryShort(current.expiresAt)}
          </span>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.8} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Set health status"
          className="glass-popover fixed inset-x-4 top-[118px] z-50 origin-top rounded-[10px] p-4 sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[300px] sm:origin-top-right"
        >
          <div className="mb-3 text-[12px] font-medium text-[var(--ink-secondary)]">
            Status
          </div>

          <div className="grid grid-cols-2 gap-2">
            {STATUS_ORDER.map((kind) => {
              const m = STATUS_META[kind];
              const selected = draftStatus === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setDraftStatus(kind);
                    if (kind === "active") {
                      setDraftExpiry("");
                      setDraftNote("");
                    }
                  }}
                  className={`btn-tactile flex items-center gap-2 rounded-[5px] border px-3 py-2 text-left text-[12px] font-medium ${
                    selected
                      ? "border-[var(--border-strong)] text-[var(--ink-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                  style={selected ? { backgroundColor: m.bgSoft } : undefined}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: m.color }}
                    aria-hidden="true"
                  />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {draftStatus !== "active" && (
            <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                  <span>Auto-return to Active</span>
                  {draftExpiry && (
                    <button
                      type="button"
                      onClick={() => setDraftExpiry("")}
                      className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="mb-2 flex flex-wrap gap-1.5">
                  {[
                    { label: "3 days", days: 3 },
                    { label: "1 week", days: 7 },
                    { label: "2 weeks", days: 14 },
                  ].map((preset) => {
                    const iso = addDaysIso(preset.days);
                    const active = draftExpiry === iso;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setDraftExpiry(iso)}
                        className={`btn-tactile rounded-full border px-2.5 py-1 text-[11px] ${
                          active
                            ? "border-[var(--border-strong)] bg-[var(--cta-bg)] font-medium text-[var(--cta-text)]"
                            : "border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="date"
                  min={minDate}
                  value={draftExpiry}
                  onChange={(e) => setDraftExpiry(e.target.value)}
                  className="w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>

              <div>
                <input
                  type="text"
                  maxLength={120}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="Optional note (e.g. cold, left knee)"
                  className="w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-tactile rounded-full px-3 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save(draftStatus, draftExpiry || null, draftNote || null)}
              className="btn-tactile rounded-full bg-[var(--cta-bg)] px-4 py-1.5 text-[12px] font-medium text-[var(--cta-text)] disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
