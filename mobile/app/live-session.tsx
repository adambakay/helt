import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { ChevronDown, Pause, Play, Square } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HrCurve, ZoneBars } from "@/components/HrCharts";
import { HrPill } from "@/components/HrPill";
import { Ring } from "@/components/Ring";
import { Button, Card, Field, IconButton, Notice, Txt, useNow } from "@/components/ui";
import { getActivity, HR_ZONES, classifyHrZone, zoneColor } from "@/lib/catalog";
import { confirm } from "@/lib/confirm";
import { formatClock, formatPace } from "@/lib/dates";
import { haptics } from "@/lib/haptics";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { hr } from "@/state/hr";
import {
  discardLive,
  finishLive,
  isHrSimulated,
  live,
  type LiveReadout,
  type LiveSession,
  pauseLive,
  readLive,
  resumeLive,
} from "@/state/live";
import { settings } from "@/state/settings";

export default function LiveSessionScreen() {
  const session = useStore(live, (s) => s.session);
  const router = useRouter();
  const leaving = useRef(false);
  const close = () => {
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/live");
  };
  useEffect(() => {
    if (!session && !leaving.current) router.replace("/live");
  }, [session, router]);
  if (!session) return null;
  return <Tracker session={session} onClose={close} />;
}

function Tracker({ session, onClose }: { session: LiveSession; onClose: () => void }) {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const insets = useSafeAreaInsets();
  const paused = session.runningSince === null;
  const now = useNow(1000, !paused);
  const bpm = useStore(hr, (s) => s.bpm);
  const demo = useStore(settings, (s) => s.demoMode);
  const [reviewing, setReviewing] = useState(false);
  const activity = getActivity(session.activityType);
  const readout = readLive(session, now);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={[styles.top, { paddingTop: insets.top + 4 }]}>
        <IconButton icon={ChevronDown} label="Minimize session" onPress={onClose} size={24} />
        <Txt size={17} weight="semibold" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
          {session.title}
        </Txt>
        <HrPill />
      </View>

      {reviewing ? (
        <Review
          session={session}
          readout={readout}
          onSaved={onClose}
          onResume={() => {
            setReviewing(false);
            resumeLive();
          }}
        />
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {activity.isRecoveryModality ? (
              <RecoveryView readout={readout} bpm={bpm} paused={paused} />
            ) : (
              <CardioView readout={readout} bpm={bpm} paused={paused} gps={session.gps} />
            )}
            {session.gpsMessage && <Notice>{session.gpsMessage}</Notice>}
            {isHrSimulated() && !demo && <Notice>This heart rate is simulated and will not be saved to your server.</Notice>}
          </ScrollView>
          <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Button
              label={paused ? "Resume" : "Pause"}
              icon={paused ? Play : Pause}
              style={{ minWidth: 140 }}
              onPress={() => {
                haptics.tap();
                if (paused) resumeLive();
                else pauseLive();
              }}
            />
            <Button
              label="Finish"
              icon={Square}
              kind="primary"
              style={{ minWidth: 140 }}
              onPress={() => {
                haptics.tap();
                pauseLive();
                setReviewing(true);
              }}
            />
          </View>
        </>
      )}
    </View>
  );
}

function BigBpm({ bpm, size }: { bpm: number | null; size: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }} accessible accessibilityLabel={bpm ? `${bpm} beats per minute` : "No heart rate"}>
      <Txt size={size} weight="semibold" maxFontSizeMultiplier={1.1} color={bpm === null ? colors.inkMuted : colors.ink} style={{ lineHeight: size * 1.08 }}>
        {bpm ?? "––"}
      </Txt>
      <Txt size={15} color={colors.inkMuted}>
        bpm
      </Txt>
    </View>
  );
}

const Metric = ({ label, value }: { label: string; value: string }) => (
  <View style={{ flex: 1, gap: 2 }} accessible>
    <Txt size={12} color={colors.inkMuted}>
      {label}
    </Txt>
    <Txt size={19} weight="semibold" numberOfLines={1}>
      {value}
    </Txt>
  </View>
);

const dash = (n: number | null) => (n === null ? "––" : String(n));

function CardioView({ readout: r, bpm, paused, gps }: { readout: LiveReadout; bpm: number | null; paused: boolean; gps: boolean }) {
  const zone = bpm === null ? null : HR_ZONES.find((z) => z.key === classifyHrZone(bpm))!;
  return (
    <>
      <View style={styles.hero}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={13} weight="medium" color={zone?.color ?? colors.inkMuted}>
            {zone ? `${zone.label} ${zone.name}` : "No heart rate"}
          </Txt>
          <BigBpm bpm={bpm} size={76} />
          <Txt size={28} weight="medium" color={paused ? colors.mustard : colors.inkSecondary}>
            {formatClock(r.elapsedMs / 1000)}
            {paused && <Txt size={14} color={colors.mustard}>{"  Paused"}</Txt>}
          </Txt>
        </View>
        <View style={{ width: 116, gap: 4 }}>
          <Ring label="Strain" value={r.strain.toFixed(1)} fraction={r.strain / 21} color={colors.strain} size={104} />
          {r.strainEstimated && r.elapsedMs > 20_000 && (
            <Txt size={11} color={colors.inkMuted} style={{ textAlign: "center" }}>
              Estimated from time
            </Txt>
          )}
        </View>
      </View>
      {gps && (
        <Card style={{ flexDirection: "row" }}>
          <Metric label="Distance" value={`${(r.distanceKm ?? 0).toFixed(2)} km`} />
          <Metric label="Pace /km" value={formatPace(r.paceMinPerKm)} />
          <Metric label="Average /km" value={formatPace(r.avgPaceMinPerKm)} />
        </Card>
      )}
      <Card>
        <ZoneBars zones={r.zones} bpm={bpm} />
      </Card>
      <Card style={{ flexDirection: "row" }}>
        <Metric label="Average HR" value={dash(r.avgHr)} />
        <Metric label="Max HR" value={dash(r.maxHr)} />
      </Card>
      {r.splits.length > 0 && (
        <Card style={{ gap: 8 }}>
          {r.splits.map((s) => (
            <View key={s.index} style={{ flexDirection: "row" }}>
              <Txt size={13} color={colors.inkMuted} style={{ flex: 1 }}>
                km {s.index}
              </Txt>
              <Txt size={13} weight="medium" style={{ flex: 1, textAlign: "center" }}>
                {formatPace(s.paceMinPerKm)}
              </Txt>
              <Txt size={13} color={colors.inkSecondary} style={{ flex: 1, textAlign: "right" }}>
                {s.avgHrBpm ? `${s.avgHrBpm} bpm` : "––"}
              </Txt>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function RecoveryView({ readout: r, bpm, paused }: { readout: LiveReadout; bpm: number | null; paused: boolean }) {
  return (
    <>
      <View style={{ alignItems: "center", paddingVertical: 28, gap: 14 }}>
        <Txt size={72} weight="medium" maxFontSizeMultiplier={1.1} color={paused ? colors.mustard : colors.ink} style={{ lineHeight: 80 }}>
          {formatClock(r.elapsedMs / 1000)}
        </Txt>
        <Txt size={13} color={paused ? colors.mustard : colors.inkMuted}>
          {paused ? "Paused" : "Recovery session, no strain"}
        </Txt>
        <BigBpm bpm={bpm} size={40} />
      </View>
      <Card style={{ gap: 12 }}>
        <HrCurve points={r.curve} color={bpm === null ? colors.sleep : zoneColor(bpm)} />
        <View style={{ flexDirection: "row" }}>
          <Metric label="Average HR" value={dash(r.avgHr)} />
          <Metric label="Max HR" value={dash(r.maxHr)} />
        </View>
      </Card>
    </>
  );
}

function Review({
  session,
  readout,
  onSaved,
  onResume,
}: {
  session: LiveSession;
  readout: LiveReadout;
  onSaved: () => void;
  onResume: () => void;
}) {
  const insets = useSafeAreaInsets();
  const activity = getActivity(session.activityType);
  const [notes, setNotes] = useState("");
  const [distance, setDistance] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typed = distance ? Number(distance.replace(",", ".")) : null;
  const badDistance = typed !== null && !(typed > 0 && typed <= 1000);
  const askDistance = activity.category === "cardio" && !(readout.distanceKm && readout.distanceKm > 0.05);

  const save = async () => {
    if (badDistance) return setError("Enter the distance in kilometres, for example 2.5.");
    setSaving(true);
    try {
      await finishLive({ notes, distanceKm: askDistance ? typed : null });
      haptics.success();
      onSaved();
    } catch {
      setSaving(false);
      setError("This phone could not store the session. Free up some space and save again.");
    }
  };
  const discard = async () => {
    if (await confirm({ title: `Discard ${session.title}?`, message: "This session is deleted.", action: "Discard", destructive: true })) {
      onSaved();
      discardLive();
    }
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Card style={{ flexDirection: "row" }}>
        <Metric label="Time" value={formatClock(readout.elapsedMs / 1000)} />
        <Metric label="Average HR" value={dash(readout.avgHr)} />
        {activity.isRecoveryModality ? (
          <Metric label="Max HR" value={dash(readout.maxHr)} />
        ) : (
          <Metric label="Strain" value={readout.strain.toFixed(1)} />
        )}
        {!askDistance && readout.distanceKm !== null && <Metric label="Distance" value={`${readout.distanceKm.toFixed(2)} km`} />}
      </Card>
      {readout.curve.length > 1 && (
        <Card>
          <HrCurve points={readout.curve} color={activity.isRecoveryModality ? colors.sleep : colors.strain} />
        </Card>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      {askDistance && (
        <Field label="Distance in km" value={distance} onChangeText={setDistance} inputMode="decimal" placeholder="Optional" maxLength={7} />
      )}
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={2000} placeholder="Optional" />
      <Button label={saving ? "Saving…" : "Save to Helt"} kind="primary" disabled={saving} onPress={() => void save()} />
      <Button label="Resume session" disabled={saving} onPress={onResume} />
      <Button label="Discard session" kind="plain" disabled={saving} onPress={() => void discard()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 4,
    paddingRight: 16,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  hero: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  controls: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
