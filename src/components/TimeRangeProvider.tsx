"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { TimeRangeKey } from "@/types/health";

const STORAGE_KEY = "baseline-time-range";
const VALID_RANGES = new Set<TimeRangeKey>(["30d", "90d", "180d", "365d", "all"]);

interface TimeRangeContextValue {
  range: TimeRangeKey;
  setRange: (next: TimeRangeKey) => void;
}

const TimeRangeContext = createContext<TimeRangeContextValue>({
  range: "all",
  setRange: () => {},
});

export function TimeRangeProvider({ children }: { children: React.ReactNode }) {
  const [range, setRangeState] = useState<TimeRangeKey>("all");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as TimeRangeKey | null;
      if (saved && VALID_RANGES.has(saved)) {
        setRangeState(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function setRange(next: TimeRangeKey) {
    setRangeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  return (
    <TimeRangeContext.Provider value={{ range, setRange }}>
      {children}
    </TimeRangeContext.Provider>
  );
}

export function useTimeRange(): TimeRangeContextValue {
  return useContext(TimeRangeContext);
}
