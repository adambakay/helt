import type { ReactNode } from "react";

/** The 10px rounded square that carries a metric's colour beside its title. Always paired with text. */
export function MetricPip({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
      style={{ backgroundColor: color }}
    />
  );
}

/** Card heading in the Overview grammar: metric pip, then title. The pip stays on the first line. */
export function CardTitle({
  pip,
  as: Tag = "h2",
  variant = "card-title",
  children,
}: {
  pip: string;
  as?: "h2" | "h3" | "div";
  variant?: "card-title" | "section-title";
  children: ReactNode;
}) {
  return (
    <Tag className={`${variant} flex min-w-0 items-start gap-2 [&>:first-child]:mt-[5px]`}>
      <MetricPip color={pip} />
      <span className="min-w-0">{children}</span>
    </Tag>
  );
}

/**
 * Alert plate. `.vermilion-card` is dark in both themes but sets no ink tokens, so `dark`
 * re-scopes them; without it, light-theme ink lands on the dark plate.
 */
export const ALERT_PLATE = "dark vermilion-card";

/** Cream badge for use on an alert plate. */
export const ALERT_PLATE_BADGE =
  "badge border border-[color-mix(in_oklab,var(--cream)_25%,transparent)] bg-[color-mix(in_oklab,var(--cream)_14%,transparent)] text-[var(--cream)]";
