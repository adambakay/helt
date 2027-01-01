import { CloudUpload, Utensils } from "lucide-react-native";
import { RefreshControl, StyleSheet, View } from "react-native";
import { ConnectCard } from "@/components/Connect";
import { Ring } from "@/components/Ring";
import { Screen } from "@/components/Screen";
import { Button, Card, Notice, SectionTitle, Tag, Txt } from "@/components/ui";
import { formatDay, formatTime, localDate } from "@/lib/dates";
import { toActivity, workoutFromPayload } from "@/lib/demo";
import { useStore } from "@/lib/store";
import { colors, radius } from "@/lib/theme";
import type { Bootstrap, EarlyWarning, TodayActivity } from "@/lib/types";
import { belongsTo, data, refresh, syncQueue } from "@/state/data";
import { modeOf, settings, uploadTargetOf } from "@/state/settings";

const STATUS_LABEL = { active: null, sick: "Sick", injured: "Injured", on_break: "On break" } as const;

export default function Home() {
  const bootstrap = useStore(data, (s) => s.bootstrap);
  const bootstrapAt = useStore(data, (s) => s.bootstrapAt);
  const refreshing = useStore(data, (s) => s.refreshing);
  const error = useStore(data, (s) => s.error);
  const mode = useStore(settings, modeOf);
  const status = bootstrap ? STATUS_LABEL[bootstrap.userStatus.status] : null;

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.inkSecondary} />
      }
    >
      <View style={styles.header}>
        <View>
          <Txt size={12} weight="semibold" color={colors.inkMuted} style={{ letterSpacing: 2 }}>
            HELT
          </Txt>
          <Txt size={28} weight="semibold" accessibilityRole="header">
            {formatDay(bootstrap?.date ?? localDate())}
          </Txt>
        </View>
        {mode === "demo" ? (
          <Tag label="Demo data" color={colors.mustard} soft={colors.mustardSoft} />
        ) : (
          status && <Tag label={status} color={colors.mustard} soft={colors.mustardSoft} />
        )}
      </View>

      <PendingBanner />
      {mode === "none" && <ConnectCard />}
      {mode === "server" && error && (
        <Notice tone="danger">
          {bootstrapAt ? `${error}. Showing data from ${formatTime(new Date(bootstrapAt).toISOString())}.` : error}
        </Notice>
      )}
      {mode === "server" && !bootstrap && !error && (
        <Txt size={14} color={colors.inkMuted}>
          Loading your overview…
        </Txt>
      )}
      {bootstrap && <Overview data={bootstrap} />}
    </Screen>
  );
}

function PendingBanner() {
  const queue = useStore(data, (s) => s.queue);
  const syncing = useStore(data, (s) => s.syncing);
  const mode = useStore(settings, modeOf);
  const target = useStore(settings, uploadTargetOf);
  // Settings lists workouts that wait for another server
  const waiting = mode === "server" ? queue.filter((q) => belongsTo(q, target)) : queue;
  if (waiting.length === 0 || mode === "demo") return null;
  const count = `${waiting.length} ${waiting.length === 1 ? "workout" : "workouts"}`;
  return (
    <View style={styles.pending}>
      <CloudUpload size={18} color={colors.mustard} />
      <Txt size={13} color={colors.inkSecondary} style={{ flex: 1, lineHeight: 18 }}>
        {syncing ? `Syncing ${count}…` : `${count} saved on this phone, waiting to sync`}
      </Txt>
      {mode === "server" && !syncing && <Button label="Sync" compact onPress={() => void syncQueue().then(() => refresh())} />}
    </View>
  );
}

function Overview({ data: b }: { data: Bootstrap }) {
  const { sleepPct, recoveryPct, strain, banisterTarget } = b.todayScores;
  const pct = (n: number | null) => (n === null ? "—" : String(Math.round(n)));
  return (
    <>
      <Card style={{ paddingVertical: 20, gap: 14 }}>
        <View style={{ flexDirection: "row" }}>
          <Ring label="Sleep" value={pct(sleepPct)} unit={sleepPct === null ? "" : "%"} fraction={(sleepPct ?? 0) / 100} color={colors.sleep} />
          <Ring label="Recovery" value={pct(recoveryPct)} unit={recoveryPct === null ? "" : "%"} fraction={(recoveryPct ?? 0) / 100} color={colors.recovery} />
          <Ring
            label="Strain"
            value={strain === null ? "—" : strain.toFixed(1)}
            fraction={(strain ?? 0) / 21}
            color={colors.strain}
            target={
              banisterTarget && {
                from: banisterTarget.recommendedStrainMin / 21,
                to: banisterTarget.recommendedStrainMax / 21,
              }
            }
          />
        </View>
        {banisterTarget && (
          <Txt size={12} color={colors.inkMuted} style={{ textAlign: "center" }}>
            Strain target {banisterTarget.recommendedStrainMin.toFixed(1)}–{banisterTarget.recommendedStrainMax.toFixed(1)}
          </Txt>
        )}
      </Card>

      <Vitals warning={b.earlyWarning} date={b.date} />
      <Activities activities={b.todayActivities} date={b.date} />
      <Nutrition n={b.todayNutrition} />
    </>
  );
}

const SHORT: Record<string, string> = { hrv: "HRV", rhr: "RHR", temp: "Temp", rr: "Resp", spo2: "SpO2" };

function Vitals({ warning, date }: { warning: EarlyWarning; date: string }) {
  if (warning.outliers.length === 0) {
    return <Notice>Overnight vitals appear after 14 nights of data.</Notice>;
  }
  const nights = warning.consecutiveElevatedRhrNights;
  const stale = warning.date !== null && warning.date !== date;
  return (
    <Card style={{ gap: 12 }}>
      {(nights > 0 || stale) && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {nights > 0 && (
            <Tag
              label={`Resting HR elevated ${nights} ${nights === 1 ? "night" : "nights"}`}
              color={colors.danger}
              soft={colors.dangerSoft}
            />
          )}
          {stale && <Tag label={`From ${formatDay(warning.date!)}`} color={colors.inkSecondary} soft={colors.elevated} />}
        </View>
      )}
      <View style={{ flexDirection: "row" }}>
        {warning.outliers.map((o) => {
          const value =
            o.latest === null ? "—" : o.key === "temp" ? `${o.latest > 0 ? "+" : ""}${o.latest.toFixed(1)}` : String(o.latest);
          const z = o.zScore === null ? null : `${o.zScore > 0 ? "+" : ""}${o.zScore.toFixed(1)}σ`;
          return (
            <View
              key={o.key}
              style={{ flex: 1, alignItems: "center", gap: 5 }}
              accessible
              accessibilityLabel={`${o.label} ${value} ${o.unit}${z ? `, ${z} from baseline` : ""}${o.isOutlier ? ", outlier" : ""}`}
            >
              <Txt size={12} color={colors.inkSecondary} maxFontSizeMultiplier={1.2}>
                {SHORT[o.key] ?? o.label}
              </Txt>
              <Txt size={17} weight="medium" color={o.isOutlier ? colors.danger : colors.ink} maxFontSizeMultiplier={1.2}>
                {value}
              </Txt>
              <Txt size={11} color={colors.inkMuted} maxFontSizeMultiplier={1.2}>
                {o.unit}
              </Txt>
              <Txt
                size={11}
                weight={o.isOutlier ? "semibold" : "regular"}
                color={o.isOutlier ? colors.danger : colors.inkMuted}
                maxFontSizeMultiplier={1.2}
              >
                {z ?? " "}
              </Txt>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Activities({ activities, date }: { activities: TodayActivity[]; date: string }) {
  const queue = useStore(data, (s) => s.queue);
  const demo = useStore(settings, (s) => s.demoMode);
  const synced = new Set(activities.map((a) => a.id));
  const pending = demo
    ? []
    : queue
        .filter((q) => q.payload.date === date)
        .map((q) => toActivity(workoutFromPayload(q.payload)))
        .filter((a) => !synced.has(a.id));
  const all = [...activities, ...pending].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return (
    <>
      <SectionTitle>Activities</SectionTitle>
      {all.length === 0 ? (
        <Txt size={14} color={colors.inkMuted}>
          Nothing recorded yet today.
        </Txt>
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          {all.map((a, i) => (
            <View key={a.id} style={[styles.activity, i > 0 && styles.divided]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt size={15} weight="medium" numberOfLines={1}>
                  {a.title}
                </Txt>
                <Txt size={12} color={colors.inkMuted} numberOfLines={1}>
                  {[
                    formatTime(a.startedAt),
                    `${a.durationMin} min`,
                    a.distanceKm ? `${a.distanceKm.toFixed(1)} km` : null,
                    a.totalSets ? `${a.totalSets} ${a.totalSets === 1 ? "set" : "sets"}` : null,
                    a.avgHrBpm ? `${a.avgHrBpm} bpm` : null,
                    synced.has(a.id) ? null : "Waiting to sync",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Txt>
              </View>
              {a.isRecoveryModality ? (
                <Tag label="Recovery" color={colors.recoveryText} soft={colors.recoverySoft} />
              ) : (
                <Tag label={`Strain ${a.strain.toFixed(1)}`} color={colors.strain} soft={colors.strainSoft} />
              )}
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function Nutrition({ n }: { n: Bootstrap["todayNutrition"] }) {
  const macro = (label: string, value: number, target: number) => `${label} ${Math.round(value)}/${Math.round(target)}g`;
  return (
    <View style={styles.nutrition} accessible>
      <Utensils size={16} color={colors.inkMuted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt size={14} weight="medium">
          {Math.round(n.calories).toLocaleString("en-US")}
          <Txt size={13} color={colors.inkMuted}>
            {` / ${Math.round(n.targets.calories).toLocaleString("en-US")} kcal`}
          </Txt>
        </Txt>
        <Txt size={12} color={colors.inkSecondary}>
          {[
            macro("P", n.proteinG, n.targets.proteinG),
            macro("C", n.carbsG, n.targets.carbsG),
            macro("F", n.fatG, n.targets.fatG),
          ].join("   ")}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52 },
  pending: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.mustardSoft,
  },
  activity: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 10 },
  divided: { borderTopWidth: 1, borderTopColor: colors.line },
  nutrition: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 28,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
});
