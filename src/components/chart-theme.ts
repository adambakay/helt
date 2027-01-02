import type { CSSProperties } from "react";

/** Recharts tooltip surface: the popover layer from DESIGN.md. */
export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "var(--bg-elevated)",
  border: "1px solid var(--border-strong)",
  borderRadius: 10,
  fontSize: 12,
  color: "var(--ink-primary)",
};
