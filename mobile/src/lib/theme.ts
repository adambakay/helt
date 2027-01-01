/** Helt obsidian dark tokens. Values mirror `.dark` in the web app's globals.css. */
export const colors = {
  canvas: "#060709",
  card: "#0d0f13",
  elevated: "#151820",
  pressed: "#1c202a",
  line: "rgba(255,255,255,0.08)",
  lineStrong: "rgba(255,255,255,0.16)",
  ink: "#f0f2f5",
  inkSecondary: "rgba(240,242,245,0.76)",
  inkMuted: "rgba(240,242,245,0.56)",
  recovery: "#22a176",
  recoverySoft: "rgba(34,161,118,0.18)",
  /** Recovery green lifted for small text on dark surfaces */
  recoveryText: "#43c795",
  sleep: "#3dd6c8",
  strain: "#5fa8ff",
  strainSoft: "rgba(95,168,255,0.16)",
  mustard: "#d9ae51",
  mustardSoft: "rgba(217,174,81,0.16)",
  danger: "#ec4f4b",
  dangerSoft: "rgba(236,79,75,0.18)",
} as const;

export const radius = { sm: 6, md: 8, lg: 10, pill: 999 } as const;
export const space = { gutter: 16, card: 14 } as const;

export const fonts = {
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semibold: "DMSans_600SemiBold",
} as const;

/** Minimum comfortable touch target (pt) */
export const TOUCH = 44;
