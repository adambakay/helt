# Helt design guideline

One rule per question. Apple's Human Interface Guidelines are the foundation; five other systems each contribute one thing they do better for a dense, single-owner health dashboard. Where sources disagree, [Conflicts resolved](#11-conflicts-resolved) names the winner.

Implementation lives in `src/app/globals.css` (tokens and shared classes), `PageHeader.tsx`, `SegmentedControl.tsx`, `TimeRangeTabs.tsx` and `chart-theme.ts`. `PRODUCT.md` wins over this file on product scope, privacy and copy.

| Source | What Helt takes from it |
|---|---|
| Apple HIG | Foundation: clarity, deference to data, touch targets, contrast, motion, translucent chrome, spatial consistency |
| IBM Carbon | Layered semantic tokens, tabular numerals, hairline-ruled data panels |
| Atlassian | Spacing scale and type roles |
| Ant Design | 12-column dashboard grid, divided rows, bounded lists |
| Google Material 3 | Window size classes |
| Microsoft Fluent 2 | Control geometry and the full state matrix |

## 1. Principles

1. **Data first.** Numbers carry the most contrast and size on any card. Chrome, labels and decoration step back.
2. **One meaning, one look.** The same metric keeps its colour, name and unit on every screen. The same control keeps its shape and place.
3. **Flat structure.** A card sits on the canvas. Inside a card, separate with a hairline or space.
4. **Shared parts first.** Use an existing class or component before writing new styles.

## 2. Colour tokens

Every colour in `src/components` and `src/app` is a CSS variable defined in both themes.

| Layer | Token | Use |
|---|---|---|
| Canvas | `--bg-canvas` | Page background |
| Surface | `--bg-surface`, `--glass-card-bg` | Cards |
| Recessed | `--bg-cream` | Fields and `.inset` notes inside a card |
| Elevated | `--bg-elevated` | Popovers, badges, meter tracks, hover fill |
| Border | `--border-subtle` / `--border-line` / `--border-strong` | Row divider / card edge / emphasis and popovers |
| Control border | `--border-control` | Field outlines, at least 3:1 |
| Ink | `--ink-primary` / `--ink-secondary` / `--ink-muted` | Values / labels / meta |
| Action | `--cta-bg`, `--cta-text` | Primary button, selected segment |
| Status | `--accent-olive` / `--accent-mustard` / `--accent-danger` and their `-soft` fills | Good / caution / problem |

Data tokens belong to a metric and are never used as decoration:

- `--data-sleep`, `--data-strain`, `--data-rest`, `--data-positive`, `--data-burn`
- `--stage-*` sleep stages, `--zone-1..5` heart-rate zones, `--macro-*`, `--quality-*`, `--energy-*`, `--muscle-*`
- `--chart-1..6` for series without a metric token; `--chart-grid`, `--chart-band`, `--chart-neutral` for scaffolding

**Raw colour is allowed in three places only:** token definitions in `globals.css`, the logo artwork (`HeltLogo.tsx`) with the browser `themeColor` metadata, and the black scrim over the live camera in the barcode scanner. `landing/` is standalone HTML, so it repeats the same values in its own `:root`; change both together.

Colour never carries meaning alone: pair it with a label, sign or position.

## 3. Typography

DM Sans for everything; IBM Plex Mono for code, URLs and keys. Tabular numerals are on globally.

| Role | Size | Weight | Class |
|---|---|---|---|
| Page title (H1) | 24, 30 from 640px | 600, tracking −0.03em | `PageHeader` |
| KPI | 28, 34 from 640px | 500 | `.kpi` + `.kpi-unit` |
| Secondary stat | 20 | 500 | `.stat` |
| Inline value | 15–16 | 500 | |
| Section title, above a group of cards | 15 | 600 | `.section-title` |
| Content card title | 15 | 500 | `.card-title` |
| Summary card label, above a number | 12 | 500 | `.card-label` |
| Field label | 12 | 500 | `.field-label` |
| Body and controls | 13 (15 for long prose) | 400–500 | |
| Meta, axis ticks, legends, badges | 11 | 400–500 | `.meta`, `.legend`, `.badge` |

- **11px is the floor.** Anything smaller is removed or enlarged.
- Labels use sentence case. No all-caps except the `HELT` wordmark.
- Fields are 16px on touch devices, which stops iOS zooming the page on focus.
- Every page has one H1; card titles are H2, and H3 inside a titled section.

## 4. Spacing

Scale: **4, 8, 12, 16, 20, 24, 32**.

| Where | Value |
|---|---|
| Between a value and its caption | 2–4 |
| Related items inside a card | 8–12 |
| Card padding | 16 on phones, 20 from 640px (`p-4 sm:p-5`) |
| Gaps between cards and between sections | 16 |
| Page gutter | 16 on phones, 24 from 640px |

The Overnight Vitals strip is the one compact card: 12 vertical, 16 horizontal, 6 between its label and value, 62px tall on desktop.

## 5. Shape and depth

| Radius | Use |
|---|---|
| 4 | Badges, thumbnails |
| 5 | Buttons, fields, segments, insets |
| 7 | Cards, segmented track (5 + 2 inset) |
| 10 | Popovers, chart tooltips |
| Full | Status control, rings, dots, meters, round activity icons |

- Cards use a 1px hairline and a faint shadow in light mode. Only popovers and dialogs cast a real shadow.
- Navigation bars are translucent and blurred, and turn solid under reduced transparency or increased contrast.
- Glow is reserved for hero data marks: the score rings and the Health Age orb.

## 6. Layout

| Window | Width | Navigation | Content |
|---|---|---|---|
| Compact | < 640 | Bottom bar, single-line Overview header | Stacked cards, 3 score rings |
| Medium | 640–1023 | Top bar | 3 score cards; 2 columns once each is about 300px wide (768) |
| Expanded | 1024–1279 | Full top bar | Side-by-side splits, 4-across KPIs |
| Large | ≥ 1280 | Full top bar | 12-column grid, 1380px maximum |

Overview order is fixed: header, 3 score cards, full-width vitals strip, sleep and activities split, then macros, net energy and Health Age.

- Cards in one row share a height.
- Lists of unknown length are bounded: activities scroll after 4, sessions paginate at 10.
- The page never scrolls sideways. Wide tables and code scroll inside their own box.
- Landing and docs use a 1120px reading column; their H1 may scale with the window.

## 7. Components

- **Page header:** `PageHeader`. Title left, controls right, same position on every page.
- **Button:** `.btn` at 36px, `.btn-sm` at 32px, `.btn-icon` at 36 × 36. Variants `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`. One primary per card or form.
- **Single choice:** `SegmentedControl` for ranges, units, tabs and filters. `TimeRangeTabs` is the only time-range switch.
- **Field:** `.field` with a visible `.field-label`, or an `aria-label` in compact rows.
- **Badge:** `.badge`, always read-only.
- **Meter:** `.meter`, 6px. Gradient bars with a marker are 8px.
- **Rows:** `divide-y` with `--border-subtle`.
- **Note inside a card:** `.inset`, a recessed fill with no border. A bordered box inside a card is never allowed.
- **Charts:** 240px tall, 200px when three share a row; dashed horizontal grid; `CHART_TOOLTIP_STYLE`; 11px ticks.

## 8. States

| State | Treatment |
|---|---|
| Hover | Interactive elements only, and only on devices with a pointer |
| Focus | 2px `--focus-ring` outline, 2px offset (drawn inside on full-width rows) |
| Pressed | Scale to 0.98 |
| Selected | `--cta-bg` fill with `aria-pressed` or `aria-current` |
| Disabled | 50% opacity, `not-allowed` cursor |
| Loading | `aria-busy`, label ends in "…", spinner where an icon exists |
| Empty | `.empty-state`, one sentence saying what is missing |
| Error | `--accent-danger` text on its soft fill, `role="alert"` |

## 9. Accessibility

- WCAG 2.2 AA in both themes: 4.5:1 for text, 3:1 for large text, field outlines and focus rings.
- Touch targets are 44px on touch devices. Fields and main buttons grow; compact controls keep their drawn size and extend an invisible hit area. Calendar day cells are 40px tall so seven fit across a phone.
- Icon-only buttons have an `aria-label`; decorative icons are `aria-hidden`.

## 10. Motion

- Motion explains a change: 140–200ms, ease-out, on transform, opacity and colour.
- Popovers grow from their trigger. Page loads have no entrance animation.
- `prefers-reduced-motion` removes movement.

## 11. Conflicts resolved

| Question | Sources disagree | Helt's answer |
|---|---|---|
| Control radius | Apple capsules, Material full-round, Carbon square | Fluent: 5px. Full-round only for the items in section 5 |
| Touch target | Material 48, Fluent and Atlassian compact 32 | Apple: 44px hit area, 36px drawn |
| Breakpoints | Carbon, Atlassian and Material differ | Material's classes at 640 / 1024 / 1280 |
| Depth | Material elevation, Apple materials, Carbon flat | Carbon's layers and hairlines; blur on navigation only |
| Type scale | Each system has its own | Atlassian's roles at the sizes in section 3, with Apple's tight tracking on large text |
| Grouping in a card | Ant nested cards, Carbon tiles | Hairlines or one borderless inset |
| Density | Carbon and Ant tight, Apple generous | 8–12 inside groups, 16 between cards |
| Accent colour | Material and Fluent brand colour on controls | Ink-coloured controls; hue belongs to data and status |
| Press feedback | Material ripple, Fluent fill | Apple: scale to 0.98 |
| Focus | Apple glow, Carbon inset border | Fluent: 2px outline |

## 12. Check before merging

1. Both themes, at 320, 390, 768, 1024 and 1440px.
2. No sideways page scroll, no text under 11px, no raw colour outside section 2's list.
3. Tab through the page: every control shows its focus ring.
4. `.gemini/skills/impeccable/scripts/impeccable detect --json --changed`, `npm run typecheck`, `npm test`, `npm run build`.
