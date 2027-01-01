<p align="center">
  <img src="./public/icon-192.png" alt="Helt" width="64" height="64" />
</p>

<h1 align="center">Helt</h1>

<p align="center">
  <strong>Open-source, self-hostable personal health OS</strong> — vitals, sleep, workouts, nutrition, N-of-1 adaptive analytics, Ageing, and built-in MCP server.<br/>
  <a href="https://helt.dev">Website</a> · <a href="https://helt.dev/docs">Documentation</a> · <a href="#self-host-in-60-seconds-docker-compose">Self-Host</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./landing/media/overview.png" />
    <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/overview.png" />
    <img src="./landing/media/overview.png" alt="Helt Overview dashboard (demo data)" width="100%" />
  </picture>
</p>

Every score and model is grounded in **peer-reviewed sports science and clinical research** with 100% transparent, inspectable code. Bring your own wearables, self-host in minutes, and own 100% of your data.

## Screenshots (Demo Data)

<table>
  <tr>
    <td width="50%">
      <strong>Health &amp; N-of-1 Drivers</strong><br/>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./landing/media/health.png" />
        <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/health.png" />
        <img src="./landing/media/health.png" alt="Helt Health view" width="100%" />
      </picture>
    </td>
    <td width="50%">
      <strong>Sleep &amp; Regularity (SRI)</strong><br/>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./landing/media/sleep.png" />
        <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/sleep.png" />
        <img src="./landing/media/sleep.png" alt="Helt Sleep view" width="100%" />
      </picture>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Fitness, ACWR &amp; 80/20 Balance</strong><br/>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./landing/media/fitness.png" />
        <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/fitness.png" />
        <img src="./landing/media/fitness.png" alt="Helt Fitness view" width="100%" />
      </picture>
    </td>
    <td width="50%">
      <strong>Nutrition &amp; AHEI-2010 Food Quality</strong><br/>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./landing/media/nutrition.png" />
        <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/nutrition.png" />
        <img src="./landing/media/nutrition.png" alt="Helt Nutrition view" width="100%" />
      </picture>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Ageing — Weekly Health Age &amp; Pace of Aging</strong><br/>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./landing/media/ageing.png" />
        <source media="(prefers-color-scheme: light)" srcset="./landing/media/light/ageing.png" />
        <img src="./landing/media/ageing.png" alt="Helt Ageing view" width="100%" />
      </picture>
    </td>
  </tr>
</table>

## Peer-Reviewed Science & Adaptive N-of-1 Machine Learning

Every formula in Helt is cited and inspectable in source code — and the longer you use it, the more tailored it becomes. Four longitudinal N-of-1 machine learning models learn your personal patterns and habits directly from your own PostgreSQL history (recovery drivers, fatigue half-life, correlated vital baselines, and real energy expenditure) without sending your data to any third-party cloud:

| Metric / Model | Research Basis | Implementation |
|---|---|---|
| **HRV & Recovery** | 60-day `ln(RMSSD)` smallest worthwhile change (`±0.5 SD`) + acute vital z-scores (Plews et al., 2013; 2022–2025 wearable `ln(RMSSD)` systematic reviews) | [`src/lib/analytics.ts`](./src/lib/analytics.ts) |
| **Multivariate Early Warning & NightSignal** | UCSF TemPredict (Smarr et al., 2020), Ledoit-Wolf Mahalanobis distance (`Dₘ`), and Stanford NightSignal multi-night RHR persistence (Mishra et al., 2020 *Nature BME*) | [`src/lib/ml-engine.ts`](./src/lib/ml-engine.ts), [`src/lib/analytics.ts`](./src/lib/analytics.ts) |
| **Sleep Regularity (SRI) & Social Jetlag** | Sleep Regularity Index (`0–100`) & circadian midpoint shift — UK Biobank n=60,977 (Windred et al., 2024 *SLEEP*; Roenneberg et al.) | [`src/lib/analytics.ts`](./src/lib/analytics.ts) |
| **Training Balance (EWMA ACWR & Polarized / Pyramidal)** | EWMA Acute:Chronic Workload Ratio (Williams et al., 2017 *BJSM*; 2024–2025 multilevel meta-analyses) + Polarized vs. Pyramidal cardio intensity balance (Oliveira et al., 2024 *Sports Medicine*; Seiler, 2010) | [`src/lib/analytics.ts`](./src/lib/analytics.ts) |
| **Strain & Fatigue Decay** | Edwards HR-Zone TRIMP (1993), Hristov muscular INOL, Banister Impulse-Response model (1975), and zero-strain recovery modality catalog | [`src/lib/analytics.ts`](./src/lib/analytics.ts), [`src/lib/activity-catalog.ts`](./src/lib/activity-catalog.ts), [`src/lib/ml-engine.ts`](./src/lib/ml-engine.ts) |
| **Health Age & Pace of Aging** | VO2 max longevity umbrella reviews (Lang et al., 2024 *BJSM*, 20.9M obs; Angadi et al., 2025 *BJSM*; Kokkinos et al., 2022 *JACC*, n=750k), HUNT (Nes et al., 2014), Copenhagen RHR (Jensen et al., 2013), and UK Biobank sleep | [`src/lib/analytics.ts`](./src/lib/analytics.ts) |
| **Food Quality, Protein & Fiber** | **AHEI-2010** (#1 diet for healthy aging in Tessier et al., 2025 *Nature Medicine*, n=105k; Chiuve et al., 2012), ultra-processed food risk (Lane et al., 2024 *BMJ*, ~10M obs), protein `≥1.6 g/kg` (Morton et al., 2018 *BJSM*), and `30g` daily fiber floor (Reynolds et al., 2019 *Lancet*) | [`src/lib/nutrition-quality.ts`](./src/lib/nutrition-quality.ts), [`src/components/NutritionView.tsx`](./src/components/NutritionView.tsx) |
| **Adaptive TDEE & Recovery Drivers** | Hall et al. (2011) energy-balance dynamics + Bayesian-shrunk Ridge regression (including thermal/mobility recovery modalities) | [`src/lib/ml-engine.ts`](./src/lib/ml-engine.ts) |

## Features
- **Overview & Daily Scores** — Day calendar picker, **Sleep · Recovery · Strain** scores (transparent, peer-reviewed formulas with expandable driver breakdowns), overnight vital summary cards, tracked sleep & activities with one-click reclassification (including zero-strain recovery modalities like sauna, cold plunge, and stretching), and auto-expiring status (`Active`, `Sick`, `Injured`, `On Break`).
- **Health & N-of-1 Adaptive Models** — Long-term 30D / 90D / 180D / ALL trends with personal `p10–p90` baselines plus four longitudinal models:
  - **Personal Recovery Drivers** (Bayesian shrinkage + Ridge regression)
  - **Multivariate Anomaly Detection** (regularized Mahalanobis distance across 5 overnight vitals)
  - **Adaptive Strain Target** (personal fatigue decay + status-aware target band)
  - **Adaptive Energy Balance / TDEE** (weight trend + logged intake)
- **Sleep** — Stage breakdown (Deep, REM, Light, Awake), efficiency, bedtime/wake consistency, and adaptive sleep need derived from recovery history.
- **Fitness** — Strength & cardio analytics, **Latest Lifts & Progressive Overload** next-session targets, custom 5-zone HR calibration, HR timeline charts, per-workout anatomical muscle map, and km splits.
- **Nutrition** — **AHEI-2010 Food Quality** radial score (`0–100`), Macro Dot Matrix (`g | %`), Net Energy balance, **USDA FoodData Central** (400k+ foods) + **Open Food Facts** search, and **mobile camera barcode scanner** (iOS Safari + Android).
- **Ageing** — Weekly **Health Age & Pace of Aging** computed from VO2 max, resting HR, HRV, sleep, and weekly training zones.
- **Built-in MCP Server (`/api/mcp`)** — Streamable HTTP MCP server for Claude, ChatGPT, Codex, or any MCP client to discuss trends, analyze workouts, search foods, and log meals from desktop or mobile.
- **Multi-Device Connectors** — Connect wearables and fitness platforms from **Settings → Connections** with automatic 15-minute sync and ±15 min workout deduplication:
  - **Direct Cloud / OAuth / API:** Google Health (Fitbit), Apple Health (REST webhook), Hevy, Oura Ring, WHOOP, Polar, Strava, Withings, and Ultrahuman Ring AIR.
  - **Bridges & File Import:** Garmin Connect, Amazfit (Zepp), Samsung Health, Coros, Suunto, and Wahoo via Apple Health / Google Health Connect / Strava + universal **`.gpx` / `.tcx`** workout file upload.

## Self-Host in 60 Seconds (Docker Compose)

```bash
git clone https://github.com/adambakay/helt.git
cd helt
cp .env.example .env
# Edit .env to set APP_PASSWORD, SESSION_SECRET, MCP_API_KEY, and APPLE_HEALTH_INGEST_KEY (for Apple Health pushes)
docker compose up -d
```

Open `http://localhost:3000`.

## Local Development

```bash
npm install
npm run dev
```

Without `DATABASE_URL`, Helt starts in local demo mode with 180 days of synthetic sample data.

## License

**PolyForm Noncommercial License 1.0.0** — free to use, modify, and self-host for personal, educational, and non-commercial purposes. **Commercial use is strictly prohibited.** See [LICENSE](./LICENSE) for full terms.
