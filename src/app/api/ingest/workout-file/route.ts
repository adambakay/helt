import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { recordSyncRun, upsertWorkouts } from "@/lib/store";
import type { Workout, WorkoutHrPoint } from "@/types/health";

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseGpxOrTcx(xml: string, fileName: string): Workout {
  const lowerName = fileName.toLowerCase();
  const isTcx = lowerName.endsWith(".tcx") || xml.includes("<TrainingCenterDatabase");

  const nameMatch =
    xml.match(/<name>([^<]+)<\/name>/i) ||
    xml.match(/<Activity[^>]*Sport="([^"]+)"/i);
  const rawTitle = nameMatch?.[1]?.trim() || fileName.replace(/\.(gpx|tcx)$/i, "");

  const times = [...xml.matchAll(/<time>([^<]+)<\/time>/gi)]
    .map((m) => Date.parse(m[1].trim()))
    .filter((t) => Number.isFinite(t));

  const startMs = times.length > 0 ? Math.min(...times) : Date.now() - 3600_000;
  const endMs = times.length > 1 ? Math.max(...times) : startMs + 1800_000;
  const startedAt = new Date(startMs).toISOString();
  const endedAt = new Date(endMs).toISOString();
  const durationMin = Math.max(1, Math.round((endMs - startMs) / 60_000));

  // Extract GPS coordinates & elevation for GPX/TCX
  let distanceKm = 0;
  let elevationGainM = 0;

  if (isTcx) {
    const distMatches = [...xml.matchAll(/<DistanceMeters>([0-9.]+)<\/DistanceMeters>/gi)].map(
      (m) => Number(m[1]),
    );
    if (distMatches.length > 0) {
      distanceKm = Math.max(...distMatches) / 1000;
    }
  } else {
    const pts = [...xml.matchAll(/<trkpt[^>]*lat="([^"]+)"[^>]*lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi)];
    let prevLat: number | null = null;
    let prevLon: number | null = null;
    let prevEle: number | null = null;
    for (const pt of pts) {
      const lat = Number(pt[1]);
      const lon = Number(pt[2]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        if (prevLat !== null && prevLon !== null) {
          distanceKm += haversineKm(prevLat, prevLon, lat, lon);
        }
        prevLat = lat;
        prevLon = lon;
      }
      const eleMatch = pt[3].match(/<ele>([^<]+)<\/ele>/i);
      if (eleMatch) {
        const ele = Number(eleMatch[1]);
        if (Number.isFinite(ele)) {
          if (prevEle !== null && ele > prevEle) {
            elevationGainM += ele - prevEle;
          }
          prevEle = ele;
        }
      }
    }
  }

  // Extract heart rate samples
  const hrMatches = [
    ...xml.matchAll(/<(?:gpxtpx:)?hr>(\d+)<\/(?:gpxtpx:)?hr>/gi),
    ...xml.matchAll(/<HeartRateBpm[^>]*>\s*<Value>(\d+)<\/Value>\s*<\/HeartRateBpm>/gi),
  ]
    .map((m) => Number(m[1]))
    .filter((n) => n >= 35 && n <= 230);

  const avgHrBpm =
    hrMatches.length > 0
      ? Math.round(hrMatches.reduce((a, b) => a + b, 0) / hrMatches.length)
      : null;
  const maxHrBpm = hrMatches.length > 0 ? Math.max(...hrMatches) : null;

  const hrSeries: WorkoutHrPoint[] = [];
  if (hrMatches.length >= 4) {
    const step = Math.max(1, Math.floor(hrMatches.length / 60));
    for (let i = 0; i < hrMatches.length; i += step) {
      hrSeries.push({
        min: Math.round(((i / hrMatches.length) * durationMin) * 10) / 10,
        bpm: hrMatches[i],
      });
    }
  }

  const calMatches = [...xml.matchAll(/<Calories>(\d+)<\/Calories>/gi)].map((m) => Number(m[1]));
  const activeKcal = calMatches.length > 0 ? calMatches.reduce((a, b) => a + b, 0) : null;

  const roundedDist = distanceKm > 0.05 ? Math.round(distanceKm * 100) / 100 : null;
  const hash = crypto.createHash("sha1").update(startedAt + rawTitle).digest("hex").slice(0, 12);

  return {
    id: `imp_${hash}`,
    externalId: `file_import:${hash}`,
    source: "file_import",
    category: roundedDist ? "cardio" : "other",
    title: rawTitle,
    startedAt,
    endedAt,
    date: startedAt.slice(0, 10),
    durationMin,
    volumeKg: null,
    totalSets: null,
    distanceKm: roundedDist,
    avgPaceMinPerKm:
      roundedDist && roundedDist > 0.2
        ? Math.round((durationMin / roundedDist) * 100) / 100
        : null,
    avgHrBpm,
    maxHrBpm,
    activeKcal,
    hrZones: null,
    cardioDetails:
      elevationGainM > 0 || hrSeries.length > 0
        ? {
            elevationGainM: elevationGainM > 0 ? Math.round(elevationGainM) : null,
            hrSeries: hrSeries.length > 0 ? hrSeries : undefined,
          }
        : null,
    exercises: [],
    notes: `Imported from ${fileName}`,
  };
}

export async function POST(req: NextRequest) {
  const startedAt = new Date().toISOString();
  try {
    const form = await req.formData();
    const files = form.getAll("files");
    if (files.length === 0) {
      return NextResponse.json({ error: "No .gpx or .tcx files uploaded." }, { status: 400 });
    }

    const parsed: Workout[] = [];
    for (const item of files) {
      if (!(item instanceof File)) continue;
      const text = await item.text();
      if (!text.includes("<gpx") && !text.includes("<TrainingCenterDatabase")) {
        continue;
      }
      parsed.push(parseGpxOrTcx(text, item.name));
    }

    if (parsed.length === 0) {
      return NextResponse.json(
        { error: "No valid GPX or TCX workout tracks found in uploaded files." },
        { status: 400 },
      );
    }

    await upsertWorkouts(parsed);
    await recordSyncRun({
      provider: "file_import",
      status: "success",
      recordsSynced: parsed.length,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      imported: parsed.length,
      workouts: parsed.map((w) => ({ title: w.title, date: w.date, durationMin: w.durationMin })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse workout file" },
      { status: 500 },
    );
  }
}
