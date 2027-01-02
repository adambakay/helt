/**
 * Brand artwork for the sign-in page: the five source colours printed as a halftone arc.
 * Dots are quantised into a few sizes and merged into one path per colour and size, so the
 * whole drawing is a couple of dozen elements. All maths is deterministic for hydration.
 */
const W = 480;
const H = 560;
const PITCH = 13;
const INKS = ["var(--cobalt)", "var(--cream)", "var(--solar)", "var(--vermilion)"];
const SIZES = 6;

function buildPaths(): { key: string; ink: string; width: number; d: string }[] {
  const buckets = new Map<string, string[]>();
  for (let row = 0; row * PITCH < H + PITCH; row++) {
    for (let col = 0; col * PITCH < W + PITCH; col++) {
      // Alternate rows shift by half a pitch: a 45° print screen
      const x = col * PITCH + (row % 2 ? PITCH / 2 : 0);
      const y = row * PITCH;
      const u = x / W;
      const ridge = 96 + 330 * (u - 0.3) * (u - 0.3);
      const t = (y - ridge) / 330;
      if (t <= 0 || t >= 1) continue;
      // An ordered 2×2 offset breaks up the edge between two inks
      const dither = (((row % 2) * 2 + (col % 2)) / 3 - 0.5) * 0.5;
      const ink = Math.max(0, Math.min(3, Math.floor(t * 4 + dither)));
      const fade = Math.min(1, t * 7) * Math.min(1, (1 - t) * 2.4);
      const size = Math.round(fade * SIZES);
      if (size === 0) continue;
      const key = `${ink}-${size}`;
      const list = buckets.get(key) ?? [];
      list.push(`M${x} ${y}h0`);
      buckets.set(key, list);
    }
  }
  return [...buckets.entries()].map(([key, dots]) => {
    const [ink, size] = key.split("-").map(Number);
    return { key, ink: INKS[ink], width: (size / SIZES) * PITCH * 0.86, d: dots.join("") };
  });
}

const PATHS = buildPaths();

export function HalftoneArc({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      {PATHS.map((p) => (
        <path
          key={p.key}
          d={p.d}
          stroke={p.ink}
          strokeWidth={p.width.toFixed(2)}
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </svg>
  );
}
