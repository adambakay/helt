"use client";

import { useId } from "react";

export function HeltLogoMark({ className = "h-7 w-7" }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const metalGrad = `helt-metal-${uid}`;
  const bevelGrad = `helt-bevel-${uid}`;
  const shadowId = `helt-shadow-${uid}`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[6px] border border-[rgba(255,255,255,0.14)] bg-gradient-to-br from-[#1d1e22] via-[#101013] to-[#070709] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_8px_rgba(0,0,0,0.45)] ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-[78%] w-[78%]">
        <defs>
          <linearGradient id={metalGrad} x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#d0d3da" />
            <stop offset="100%" stopColor="#777b86" />
          </linearGradient>
          <linearGradient id={bevelGrad} x1="6" y1="6" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <filter id={shadowId} x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0.6" dy="1.35" stdDeviation="1.1" floodColor="#000000" floodOpacity="0.75" />
          </filter>
        </defs>

        <g filter={`url(#${shadowId})`}>
          <path
            d="M7.5 7V25M24.5 7V25M7.5 16H12L14.7 10.8L17.8 21L20.3 16H24.5"
            stroke={`url(#${metalGrad})`}
            strokeWidth="2.15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <path
          d="M7.5 7V25M24.5 7V25M7.5 16H12L14.7 10.8L17.8 21L20.3 16H24.5"
          transform="translate(-0.3 -0.35)"
          stroke={`url(#${bevelGrad})`}
          strokeWidth="0.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
