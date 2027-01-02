import type { CSSProperties } from "react";

/** Recharts tooltip surface: the popover layer from DESIGN.md. */
const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "var(--bg-popover)",
  border: "1px solid var(--border-strong)",
  borderRadius: 12,
  boxShadow: "var(--popover-shadow)",
  padding: "8px 12px",
  fontSize: 12,
  color: "var(--ink-primary)",
};

const TOOLTIP_BASE = {
  contentStyle: CHART_TOOLTIP_STYLE,
  itemStyle: { color: "var(--ink-primary)", paddingBlock: 1 } satisfies CSSProperties,
  labelStyle: { color: "var(--ink-secondary)", marginBottom: 4 } satisfies CSSProperties,
};

/** Spread onto <Tooltip> in line and composed charts: dashed crosshair. */
export const CHART_TOOLTIP = {
  ...TOOLTIP_BASE,
  cursor: { stroke: "var(--border-control)", strokeDasharray: "3 3" },
};

/** Spread onto <Tooltip> in bar charts: a soft column behind the bar. */
export const CHART_TOOLTIP_BAR = {
  ...TOOLTIP_BASE,
  cursor: { fill: "var(--bg-hover)" },
};
