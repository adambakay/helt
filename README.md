# Helt (`helt.dev`)

**Self-hostable personal health OS** — vitals, sleep, workouts, nutrition, adaptive N-of-1 analytics, Ageing metrics, and a built-in **MCP server** for LLMs. Bring your own wearables, self-host in minutes, and own 100% of your data.

## Features
- **Overview & Daily Scores** — Day calendar picker, **Sleep · Recovery · Strain** scores (transparent, peer-reviewed formulas with expandable driver breakdowns), overnight vital summary cards, tracked sleep & daily activities (including daytime naps), and auto-expiring status (`Active`, `Sick`, `Injured`, `On Break`).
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
# Edit .env to set APP_PASSWORD, SESSION_SECRET, and MCP_API_KEY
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
