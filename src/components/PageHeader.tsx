import type { ReactNode } from "react";

/** Canonical page header: one H1 style, optional meta beside it, controls on the trailing edge. */
export function PageHeader({
  title,
  meta,
  children,
  singleLine = false,
}: {
  title: string;
  meta?: ReactNode;
  children?: ReactNode;
  /** Keep title and controls on one row at every width (Overview). */
  singleLine?: boolean;
}) {
  return (
    <header
      className={`page-header relative flex items-center justify-between gap-x-2 gap-y-3 sm:gap-x-4 ${
        singleLine ? "" : "flex-wrap"
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 sm:gap-x-3">
        <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
          {title}
        </h1>
        {meta}
      </div>
      {children && <div className="flex max-w-full shrink-0 items-center gap-2">{children}</div>}
    </header>
  );
}
