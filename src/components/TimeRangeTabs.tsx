"use client";

import { SegmentedControl } from "@/components/SegmentedControl";
import { useTimeRange } from "@/components/TimeRangeProvider";
import type { TimeRangeKey } from "@/types/health";

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "180d", label: "180D" },
  { key: "all", label: "ALL" },
];

/** Shared time-range switch for every trend page. */
export function TimeRangeTabs() {
  const { range, setRange } = useTimeRange();
  return (
    <SegmentedControl label="Time range" options={RANGES} value={range} onChange={setRange} />
  );
}
