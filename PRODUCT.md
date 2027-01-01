# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Health- and training-focused individuals who wear fitness trackers or smartwatches and want full ownership of their biometrics, workouts, and nutrition without vendor lock-in or recurring subscriptions. Used daily on desktop and mobile browsers (including iOS PWA) to check morning recovery, overnight vitals, sleep, training load, and food logs, and by visitors on `helt.dev` evaluating the open-source project to self-host.

## Product Purpose

Helt unifies wearable biometrics (HRV, resting heart rate, sleep stages, skin temperature, respiratory rate, SpO2, steps), strength and cardio workouts, and nutrition tracking into one self-hosted personal health dashboard (`my.helt.dev`) paired with a public landing and documentation site (`helt.dev`). Success means users can quickly understand how recovered they are, what training load fits today, how their habits affect long-term pace of ageing, and inspect the exact formula behind every number.

## Positioning

Every score in Helt is open-formula and cited to peer-reviewed physiology and nutrition research (zero black-box scores), enhanced over time by N-of-1 personal machine learning models that run on the user's own data. It is non-commercial, open source, and device-agnostic across wearables and workout trackers.

## Operating Context

- **Daily morning & daytime check-ins:** Overview (`/`) for Sleep, Recovery, Strain, Overnight Vitals, daily tracked sleep/activities, nutrition snapshot, and weekly Health Age; calendar picker for historical days; user health status (`Active`, `Sick`, `Injured`, `On Break`) with optional auto-expiry.
- **Deep-dive views:** Health (`/health`), Sleep (`/sleep`), Fitness (`/fitness`), Nutrition (`/nutrition` with barcode scanning, food search, and photo/text logging), Ageing (`/health-age`), and Settings (`/settings` for profile, goals, and wearable/app connections).
- **Public showcase & docs:** Static landing page (`landing/index.html`) and full formula/usage documentation (`landing/docs.html`) hosted at `helt.dev`.
- **Integrations & automation:** Multi-provider wearable sync (Google Health, Apple Health ingest, Oura, Garmin, Polar, Amazfit, Hevy, FIT/TCX/GPX upload) and a Streamable HTTP MCP server for AI-assisted food and activity logging.

## Capabilities and Constraints

- **Data privacy & security:** Personal health data, credentials, and subdomain passwords must never appear in the public repository, landing page, docs, or demo screenshots. Public demos use synthetic demo data only.
- **Transparency:** Every computed metric (Sleep, Recovery, Strain, Health Age, Pace of Ageing, NightSignal, ACWR, AHEI food quality, adaptive TDEE) must remain inspectable and backed by documented peer-reviewed formulas.
- **Licensing:** Open source for personal/non-commercial use; commercial use is prohibited.
- **Terminology & brand hygiene:** Never reference or compare against third-party consumer health/wearable competitor apps in public copy, docs, or UI. Keep headers text-only (`HELT`) without a companion icon.
- **UI density preference:** Keep summary cards minimal — avoid redundant explanatory footers or page-redirect links on Overview cards, and keep fiber/micronutrients tracked in data and food-quality scoring without cluttering primary macro summaries.

## Brand Commitments

- **Name:** Helt (`helt.dev` public site, `my.helt.dev` personal dashboard).
- **Voice:** Clear, direct, evidence-grounded, and non-salesy — plain language over clinical jargon in daily views, with full scientific citations in documentation.
- **Assets on hand:** Logo and PWA/favicon assets in `public/` and `landing/`; dark and light demo screenshots in `landing/assets/`.

## Evidence on Hand

- Synthetic 180-day coherent demo dataset (`src/lib/demo-data.ts`) used for public previews and tests.
- Peer-reviewed citations and formula documentation in `landing/docs.html`, `landing/index.html`, and `README.md`.
- Automated analytics and MCP test suite (`src/lib/__tests__/analytics-and-mcp.test.ts`).
- No fabricated user testimonials, press logos, or commercial pricing claims.

## Product Principles

1. **Zero black-box scores:** Every metric is open-formula, reproducible, and linked to peer-reviewed literature.
2. **User-owned and privacy-first:** Self-hosted with zero vendor lock-in, zero subscriptions, and strict separation of personal data from public code.
3. **Calm, scannable daily operation:** Surface the signal for today first (Sleep, Recovery, Strain, Overnight Vitals) and keep deep analytics one tab away.
4. **Device-agnostic truth:** Combine wearables, strength logs, and nutrition into one coherent longitudinal model without penalizing recovery modalities like sauna or stretching.
5. **Personalization that earns trust:** Learn individual baselines and N-of-1 patterns over time while keeping every adjustment explainable.
