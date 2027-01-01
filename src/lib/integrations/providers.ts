export type WearableCategory = "rings" | "watches" | "fitness" | "scales" | "bridges";

export type ConnectorAuthKind = "oauth" | "token" | "token_with_email" | "bridge";

export type DirectWearableProvider =
  | "oura"
  | "whoop"
  | "polar"
  | "withings"
  | "strava"
  | "ultrahuman";

export interface DeviceConnectorMeta {
  id: DirectWearableProvider | "garmin" | "amazfit" | "samsung" | "coros_suunto";
  name: string;
  subtitle: string;
  category: WearableCategory;
  authKind: ConnectorAuthKind;
  dataTypes: string[];
  setupHint: string;
  envVars?: string[];
  docsUrl: string;
  tokenPlaceholder?: string;
}

export const DEVICE_CONNECTORS: DeviceConnectorMeta[] = [
  {
    id: "oura",
    name: "Oura Ring",
    subtitle: "Oura Cloud API v2",
    category: "rings",
    authKind: "token",
    dataTypes: ["HRV", "Resting HR", "Sleep stages", "Skin temp", "SpO2", "VO2 max", "Workouts"],
    setupHint:
      "Create a Personal Access Token in cloud.ouraring.com/personal-access-tokens and paste it above (or set OURA_PERSONAL_ACCESS_TOKEN).",
    envVars: ["OURA_PERSONAL_ACCESS_TOKEN"],
    docsUrl: "https://cloud.ouraring.com/personal-access-tokens",
    tokenPlaceholder: "Oura Personal Access Token",
  },
  {
    id: "whoop",
    name: "WHOOP",
    subtitle: "WHOOP Developer API v1",
    category: "watches",
    authKind: "oauth",
    dataTypes: ["HRV", "Resting HR", "Sleep stages", "Skin temp", "SpO2", "Workouts & HR zones"],
    setupHint:
      "Create an app at developer.whoop.com with redirect URI /api/integrations/whoop/callback and set WHOOP_CLIENT_ID + WHOOP_CLIENT_SECRET.",
    envVars: ["WHOOP_CLIENT_ID", "WHOOP_CLIENT_SECRET"],
    docsUrl: "https://developer.whoop.com/dashboard",
  },
  {
    id: "polar",
    name: "Polar",
    subtitle: "Polar AccessLink v3",
    category: "watches",
    authKind: "oauth",
    dataTypes: ["Nightly Recharge HRV", "Resting HR", "Sleep stages", "Resp rate", "Workouts & HR zones"],
    setupHint:
      "Register a client at admin.polaraccesslink.com with redirect URI /api/integrations/polar/callback and set POLAR_CLIENT_ID + POLAR_CLIENT_SECRET.",
    envVars: ["POLAR_CLIENT_ID", "POLAR_CLIENT_SECRET"],
    docsUrl: "https://admin.polaraccesslink.com",
  },
  {
    id: "strava",
    name: "Strava",
    subtitle: "Universal cardio hub (Garmin, Coros, Suunto, Amazfit, Wahoo)",
    category: "fitness",
    authKind: "oauth",
    dataTypes: ["Runs & rides", "Swims", "Pace & elevation", "Avg/max HR", "Power & cadence"],
    setupHint:
      "Create an API app at strava.com/settings/api with callback domain set to your host, then set STRAVA_CLIENT_ID + STRAVA_CLIENT_SECRET.",
    envVars: ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"],
    docsUrl: "https://www.strava.com/settings/api",
  },
  {
    id: "withings",
    name: "Withings",
    subtitle: "Body scales, ScanWatch & Sleep Analyzer",
    category: "scales",
    authKind: "oauth",
    dataTypes: ["Weight", "Sleep stages", "Heart rate", "Resp rate", "Steps"],
    setupHint:
      "Register an app at developer.withings.com with callback /api/integrations/withings/callback and set WITHINGS_CLIENT_ID + WITHINGS_CLIENT_SECRET.",
    envVars: ["WITHINGS_CLIENT_ID", "WITHINGS_CLIENT_SECRET"],
    docsUrl: "https://developer.withings.com/dashboard",
  },
  {
    id: "ultrahuman",
    name: "Ultrahuman Ring AIR",
    subtitle: "Ultrahuman Partner / Personal API",
    category: "rings",
    authKind: "token_with_email",
    dataTypes: ["HRV", "Resting HR", "Sleep stages", "Skin temp", "Steps", "VO2 max"],
    setupHint:
      "Request your personal API key from Ultrahuman support or Vision portal, enter your Ultrahuman account email and key (or set ULTRAHUMAN_API_KEY + ULTRAHUMAN_EMAIL).",
    envVars: ["ULTRAHUMAN_API_KEY", "ULTRAHUMAN_EMAIL"],
    docsUrl: "https://vision.ultrahuman.com",
    tokenPlaceholder: "Ultrahuman API key",
  },
  {
    id: "garmin",
    name: "Garmin Connect",
    subtitle: "Watches, Edge & Index scales",
    category: "bridges",
    authKind: "bridge",
    dataTypes: ["Vitals & sleep via Apple/Google Health", "Workouts via Strava or GPX/TCX"],
    setupHint:
      "Garmin restricts direct Health API keys to commercial partners. For automatic daily sync: enable Garmin Connect → Apple Health (iOS) or Google Health Connect (Android) for vitals & sleep, and Garmin → Strava for workouts — or drop .gpx / .tcx files below.",
    docsUrl: "https://connect.garmin.com",
  },
  {
    id: "amazfit",
    name: "Amazfit (Zepp)",
    subtitle: "Helio Ring, Balance, T-Rex & Bip",
    category: "bridges",
    authKind: "bridge",
    dataTypes: ["Vitals & sleep via Apple/Google Health", "Workouts via Strava or GPX/TCX"],
    setupHint:
      "In the Zepp app, open Profile → Add accounts and enable Google Health Connect (Android) or Apple Health (iOS) for vitals & sleep, plus Strava for workouts. Helt deduplicates everything automatically.",
    docsUrl: "https://www.zepp.com",
  },
  {
    id: "samsung",
    name: "Samsung Health",
    subtitle: "Galaxy Watch & Galaxy Ring",
    category: "bridges",
    authKind: "bridge",
    dataTypes: ["HRV", "Resting HR", "Sleep", "SpO2", "Steps", "Workouts"],
    setupHint:
      "Enable Samsung Health → Health Connect (Android) so vitals and sleep flow straight into your connected Google Health integration automatically.",
    docsUrl: "https://developer.samsung.com/health",
  },
  {
    id: "coros_suunto",
    name: "Coros · Suunto · Wahoo",
    subtitle: "Endurance watches & cycling computers",
    category: "bridges",
    authKind: "bridge",
    dataTypes: ["Workouts via Strava", "Sleep & HR via Apple/Google Health", "GPX/TCX import"],
    setupHint:
      "Link Coros, Suunto, or Wahoo to Strava for automatic workout sync (pace, HR, power, elevation) and to Apple Health / Google Health Connect for overnight vitals — or import .gpx / .tcx files directly below.",
    docsUrl: "https://www.strava.com/settings/api",
  },
];

export function isDirectWearableProvider(value: string): value is DirectWearableProvider {
  return (
    value === "oura" ||
    value === "whoop" ||
    value === "polar" ||
    value === "withings" ||
    value === "strava" ||
    value === "ultrahuman"
  );
}
