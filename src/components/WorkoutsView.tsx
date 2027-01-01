"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import {
  aggregateWeeklyWorkouts,
  buildExerciseProgression,
} from "@/lib/analytics";
import type { Workout } from "@/types/health";

type SourceFilter = "all" | "hevy" | "google_health" | "apple_health";

function sourceLabel(source: Workout["source"]): string {
  switch (source) {
    case "hevy":
      return "Hevy";
    case "google_health":
      return "Google Health";
    case "apple_health":
      return "Apple Health";
    case "helt_mobile":
      return "Helt Mobile";
    default:
      return "Manual";
  }
}

export function WorkoutsView({ initialWorkouts }: { initialWorkouts: Workout[] }) {
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(
    initialWorkouts[0]?.id ?? null,
  );
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const filteredWorkouts = useMemo(
    () =>
      sourceFilter === "all"
        ? workouts
        : workouts.filter((w) => w.source === sourceFilter),
    [workouts, sourceFilter],
  );

  const exerciseNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of workouts) {
      for (const ex of w.exercises) {
        counts.set(ex.title, (counts.get(ex.title) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [workouts]);

  const [selectedExercise, setSelectedExercise] = useState<string>(
    exerciseNames[0] ?? "Barbell Bench Press",
  );

  const weeklySummary = useMemo(
    () => aggregateWeeklyWorkouts(workouts).slice(-20),
    [workouts],
  );

  const progression = useMemo(
    () => buildExerciseProgression(workouts, selectedExercise),
    [workouts, selectedExercise],
  );

  async function handleHevySync() {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/sync/hevy", { method: "POST" });
      const data = await res.json();
      if (data.syncRun?.status === "success") {
        setSyncMessage(`Synced ${data.syncRun.recordsSynced} workouts.`);
        const refreshed = await fetch("/api/workouts?range=all").then((r) => r.json());
        if (refreshed.workouts) setWorkouts(refreshed.workouts);
      } else {
        setSyncMessage(data.syncRun?.errorMessage ?? "Sync failed. Check your Hevy API key.");
      }
    } catch {
      setSyncMessage("Unable to reach Hevy. Check your connection and try again.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
          Workouts
        </h1>

        <button
          type="button"
          onClick={handleHevySync}
          disabled={syncing}
          className="btn-tactile inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 text-[13px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {syncing ? "Syncing…" : "Sync Hevy"}
        </button>
      </header>

      {syncMessage && (
        <div
          role="status"
          className="rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-cream)] px-4 py-2.5 text-[13px] text-[var(--ink-secondary)]"
        >
          {syncMessage}
        </div>
      )}

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="rounded-[7px] bg-[var(--bg-surface)] p-6">
          <h2 className="mb-4 text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
            Weekly volume (kg)
          </h2>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklySummary}
                margin={{ top: 6, right: 8, left: -10, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="weekStart"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-cream)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "var(--ink-primary)",
                  }}
                  formatter={(v: unknown) => [
                    `${Number(v).toLocaleString()} kg`,
                    "Volume",
                  ]}
                />
                <Bar
                  dataKey="totalVolumeKg"
                  fill="var(--ink-primary)"
                  fillOpacity={0.82}
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-[7px] bg-[var(--bg-surface)] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[16px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Estimated 1RM
            </h2>
            <label className="sr-only" htmlFor="exercise-select">
              Select exercise
            </label>
            <select
              id="exercise-select"
              value={selectedExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              className="rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-3.5 py-1 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
            >
              {exerciseNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={progression}
                margin={{ top: 6, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border-line)" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-cream)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "var(--ink-primary)",
                  }}
                  formatter={(v: unknown, name: string) => [
                    `${v} kg`,
                    name === "bestE1RmKg" ? "Est. 1RM" : "Top set",
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="bestE1RmKg"
                  stroke="var(--accent-olive)"
                  strokeWidth={2.25}
                  dot={{ r: 2.5, fill: "var(--accent-olive)" }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-[7px] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-[16px] font-medium text-[var(--ink-primary)]">
            Sessions{" "}
            <span className="text-[13px] font-normal tabular-nums text-[var(--ink-muted)]">
              ({filteredWorkouts.length})
            </span>
          </h2>

          <div
            role="group"
            aria-label="Filter workouts by source"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] p-1"
          >
            {(
              [
                { key: "all", label: "All" },
                { key: "hevy", label: "Hevy" },
                { key: "google_health", label: "Google Health" },
                { key: "apple_health", label: "Apple Health" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={sourceFilter === opt.key}
                onClick={() => setSourceFilter(opt.key)}
                className={`btn-tactile rounded-full px-3 py-1 text-[12px] font-medium ${
                  sourceFilter === opt.key
                    ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {filteredWorkouts.slice(0, 30).map((w) => {
            const expanded = expandedId === w.id;
            const hasExercises = w.exercises.length > 0;
            return (
              <div key={w.id}>
                <button
                  type="button"
                  aria-expanded={hasExercises ? expanded : undefined}
                  onClick={() =>
                    hasExercises && setExpandedId(expanded ? null : w.id)
                  }
                  className={`row-hover flex w-full items-center gap-4 px-6 py-3.5 text-left ${
                    hasExercises ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <span className="w-4 shrink-0 text-[var(--ink-muted)]">
                    {hasExercises ? (
                      expanded ? (
                        <ChevronDown className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                      )
                    ) : null}
                  </span>
                  <span className="w-24 shrink-0 text-[12px] tabular-nums text-[var(--ink-muted)]">
                    {w.date}
                  </span>
                  <span className="flex-1 text-[14px] text-[var(--ink-primary)]">
                    {w.title}
                  </span>
                  <span className="rounded-full bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                    {sourceLabel(w.source)}
                  </span>
                  <span className="w-20 text-right text-[12px] tabular-nums text-[var(--ink-secondary)]">
                    {w.durationMin} min
                  </span>
                  <span className="w-24 text-right text-[12px] tabular-nums text-[var(--ink-primary)]">
                    {w.volumeKg
                      ? `${w.volumeKg.toLocaleString()} kg`
                      : w.avgHrBpm
                        ? `${w.avgHrBpm} bpm`
                        : "—"}
                  </span>
                </button>

                {expanded && hasExercises && (
                  <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-14 py-5">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {w.exercises.map((ex, idx) => (
                        <div
                          key={`${w.id}-${idx}`}
                          className="rounded-[5px] bg-[var(--bg-surface)] p-4"
                        >
                          <div className="text-[13px] font-medium text-[var(--ink-primary)]">
                            {ex.title}
                          </div>
                          <div className="mt-2 space-y-1 text-[12px] tabular-nums text-[var(--ink-secondary)]">
                            {ex.sets.map((s, sIdx) => (
                              <div key={sIdx} className="flex justify-between">
                                <span className="text-[var(--ink-muted)]">
                                  {s.type === "warmup" ? "W" : `Set ${sIdx + 1}`}
                                </span>
                                <span>
                                  {s.weightKg ?? 0} kg × {s.reps ?? 0}
                                  {s.rpe ? ` · RPE ${s.rpe}` : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
