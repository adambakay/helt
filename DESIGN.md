# Helt design guideline

One rule per question. Helt looks like a well-printed health journal: a warm paper ground, matte cards, one or two obsidian cards that carry the page, and five inks used with discipline. Apple's Human Interface Guidelines remain the foundation for behaviour. Where sources disagree, [Conflicts resolved](#11-conflicts-resolved) names the winner.

Implementation lives in `src/app/globals.css` (tokens and shared classes), `PageHeader.tsx`, `SegmentedControl.tsx`, `TimeRangeTabs.tsx`, `ScoreCard.tsx`, `WeekMatrix.tsx` and `chart-theme.ts`. `PRODUCT.md` wins over this file on product scope, privacy and copy.

| Source | What Helt takes from it |
|---|---|
| Apple HIG | Foundation: clarity, deference to data, touch targets, contrast, motion, translucent chrome, spatial consistency |
| IBM Carbon | Layered semantic tokens, tabular numerals, hairline-ruled data panels |
| Atlassian | Spacing scale and type roles |
| Ant Design | 12-column dashboard grid, divided rows, bounded lists |
| Google Material 3 | Window size classes |
| Microsoft Fluent 2 | Control heights and the full state matrix |

## 1. Principles

1. **Data first.** Numbers carry the most contrast and size on any card. Chrome, labels and decoration step back.
2. **One meaning, one look.** The same metric keeps its colour, name and unit on every screen. The same control keeps its shape and place.
3. **One anchor.** Each page has one obsidian card (Overview has two: Sleep and Recovery) that says where to look first. Everything else is matte.
4. **Flat structure.** A card sits on the canvas. Inside a card, separate with a hairline or space.
5. **Shared parts first.** Use an existing class or component before writing new styles.

## 2. Colour tokens

Every colour in `src/components` and `src/app` is a CSS variable with a light and a dark value.

**Source palette.** Five inks, the same in both themes, used for marks and fills:

| Ink | Token | Meaning |
|---|---|---|
| `#FFF0DC` cream | `--cream` | Text on obsidian controls, active navigation pill in dark mode |
| `#FF8F2B` solar | `--solar`, `--today` | The day being viewed or the latest period, energy deficit |
| `#E8382C` vermilion | `--vermilion`, `--data-heart` | Heart rate, out-of-range vitals |
| `#1F4BFF` cobalt | `--cobalt`, `--data-strain` | Strain and sleep telemetry |
| `#07080F` obsidian | `--obsidian` | Dark canvas, light-mode ink, primary actions |

Sage (`--accent-olive`, `--data-positive`) is the sixth hue and only means healthy. Violet and purple are not in the palette.

Solar and vermilion are too light for small text on white, so text uses their darker steps: `--today-ink`, `--accent-mustard`, `--accent-danger`.

| Layer | Token | Light | Dark |
|---|---|---|---|
| Canvas | `--bg-canvas` | `#F6F4EF` | `#07080F` |
| Card | `--bg-surface`, `--glass-card-bg` | `#FFFFFF` | `#0E1019` |
| Recessed: fields, `.inset` | `--bg-cream` | `#FAF8F3` | `#0A0C14` |
| Elevated: badges, meter tracks | `--bg-elevated` | `#EEEBE3` | `#1A1D29` |
| Popovers, chart tooltips | `--bg-popover` | `#FFFFFF` | `#161925` |
| Row divider / card edge / emphasis | `--border-subtle` / `--border-line` / `--border-strong` | obsidian at 7 / 8 / 20% | cream at 7 / 8 / 18% |
| Control border, at least 3:1 | `--border-control` | | |
| Values / labels / meta | `--ink-primary` / `--ink-secondary` / `--ink-muted` | `#07080F` | `#F7F3EC` |
| Primary button, active pill | `--cta-bg` on `--cta-text` | obsidian, cream text | cream, obsidian text |
| Good / caution / problem | `--accent-olive` / `--accent-mustard` / `--accent-danger` and `-soft` fills | | |
| Past bars | `--bar-idle` | | |

Data tokens belong to a metric and are never used as decoration:

- `--data-sleep`, `--data-strain`, `--data-heart`, `--data-rest`, `--data-positive`, `--data-burn`
- `--stage-*`: sleep depth is ordinal, so deep, REM and light are three steps of cobalt; awake is solar
- `--zone-1..5` heart-rate zones, `--macro-*`, `--quality-*`, `--energy-*`, `--muscle-*`
- `--chart-1..6` for series without a metric token; `--chart-grid`, `--chart-band`, `--chart-neutral` for scaffolding

**Raw colour is allowed in three places only:** token definitions in `globals.css`, the logo artwork (`HeltLogo.tsx`) with the browser `themeColor` metadata, and the black scrim over the live camera in the barcode scanner. `landing/` is standalone HTML and keeps its own `:root`.

Colour never carries meaning alone: pair it with a label, sign or position.

## 3. Typography

DM Sans for everything; IBM Plex Mono for code, URLs and keys. Tabular numerals are on globally.

| Role | Size | Weight | Class |
|---|---|---|---|
| Page title (H1) | 24, 30 from 640px | 600, tracking −0.03em | `PageHeader` |
| KPI | 32, 40 from 640px | 400, tracking −0.045em | `.kpi` + `.kpi-unit` |
| Hero KPI, score cards | 52 | 400, tracking −0.055em | `.kpi.kpi-hero` |
| Secondary stat | 20 | 500 | `.stat` |
| Inline value | 15–16 | 500 | |
| Section title, above a group of cards | 15 | 600 | `.section-title` |
| Card title | 15 | 500 | `.card-title` |
| Label above a number in a KPI row | 12 | 500 | `.card-label` |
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

The Overnight Vitals strip is the one compact card: 12 vertical, 16 horizontal, about 62px tall on desktop.

## 5. Shape and depth

| Radius | Use |
|---|---|
| 6 | Badges, thumbnails |
| 10 | Fields, insets |
| 16 | Popovers (chart tooltips 12) |
| 18 | Cards, segmented track |
| Full | Buttons, icon buttons, navigation pill, segments, status control, rings, meters |

- **Matte card** (`.glass-card`): 1px hairline, faint warm shadow in light mode, none in dark.
- **Anchor card** (`.glass-card.anchor-card`): obsidian in both themes. A single light falls from the top right corner (`--sheen`: solar by default, sage for sleep and food quality) under a fine SVG film grain. The class re-scopes every dark token, so its children need no overrides. Never nest a popover inside one.
- Only popovers and dialogs cast a strong shadow.
- Navigation is translucent and blurred, and turns solid under reduced transparency or increased contrast.
- No glows around data marks. The halftone arc (`HalftoneArc.tsx`) is brand artwork for the sign-in page only.

## 6. Layout

| Window | Width | Navigation | Content |
|---|---|---|---|
| Compact | < 640 | `HELT` bar on top, floating dock below | Stacked cards, 3 score rings on one anchor card |
| Medium | 640–1023 | Floating pill, short labels | 3 score cards; 2 columns once each is about 300px wide (768) |
| Expanded | 1024–1279 | Floating pill | Side-by-side splits, 4-across KPIs |
| Large | ≥ 1280 | Floating pill | 12-column grid, 1380px maximum |

Overview order is fixed: header, 3 score cards, full-width vitals strip, sleep and activities split, then macros, net energy and Health Age, then Your week.

- Cards in one row share a height.
- Lists of unknown length are bounded: activities scroll after 4, sessions paginate at 10.
- The page never scrolls sideways. Wide tables and code scroll inside their own box.

## 7. Components

- **Page header:** `PageHeader`. Title left, controls right, same position on every page.
- **Navigation:** text-only `HELT` left, `.nav-pill` centred, round icon buttons right. The active item is a solid `--cta-bg` pill.
- **Score card:** `ScoreCard`. Status square and title, change against the 7-day average (under 3% reads "Steady"), hero number, then 14 daily bars. The day being viewed is solar; the dashed line is the average of the days shown, labelled in its own gutter. Strain also shows its target range as a cobalt band that fades towards older days, because the target belongs to one day.
- **Your week:** `WeekMatrix`. Seven columns, four metrics, a 3px micro bar per cell. Each column is one button that selects the day. Amber tint marks the latest day, an ink ring marks an earlier day being viewed.
- **Button:** `.btn` at 36px, `.btn-sm` at 32px, `.btn-icon` at 36 × 36. Variants `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`. One primary per card or form.
- **Single choice:** `SegmentedControl` for ranges, units, tabs and filters. `TimeRangeTabs` is the only time-range switch.
- **Field:** `.field` with a visible `.field-label`, or an `aria-label` in compact rows.
- **Badge:** `.badge`, always read-only.
- **Meter:** `.meter`, 6px. Gradient bars with a marker are 8px.
- **Rows:** `divide-y` with `--border-subtle`.
- **Note inside a card:** `.inset`, a recessed fill with no border. A bordered box inside a card is never allowed.
- **Charts:** 240px tall, 200px when three share a row; dashed horizontal grid; spread `CHART_TOOLTIP` (or `CHART_TOOLTIP_BAR`) onto `<Tooltip>`; 11px ticks. Averages and reference values are dashed `4 4` lines. The latest or selected bar or dot is solar.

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
| Control radius | Apple capsules, Material full-round, Carbon square | Apple: capsules for buttons and segments, 10px for fields |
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
   Check text contrast on anchor cards in light mode too.
3. Tab through the page: every control shows its focus ring.
4. `.gemini/skills/impeccable/scripts/impeccable detect --json --changed`, `npm run typecheck`, `npm test`, `npm run build`.
