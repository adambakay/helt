import Constants from "expo-constants";
import { useState } from "react";
import { Switch, View } from "react-native";
import { setDemoMode } from "@/components/Connect";
import { Screen } from "@/components/Screen";
import { SensorManager } from "@/components/SensorManager";
import { Button, Card, Field, Notice, SectionTitle, Txt } from "@/components/ui";
import { createApi, normalizeServerUrl } from "@/lib/api";
import { confirm } from "@/lib/confirm";
import type { QueuedWorkout } from "@/lib/offline-queue";
import { formatDay, formatTime, localDate } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { belongsTo, data, discardQueued, loadData, moveQueuedTo, refresh, syncQueue } from "@/state/data";
import { modeOf, saveConnection, settings, uploadTargetOf } from "@/state/settings";

export default function SettingsScreen() {
  const demo = useStore(settings, (s) => s.demoMode);
  return (
    <Screen title="Settings">
      <SectionTitle>Server</SectionTitle>
      <ServerCard />
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={15} weight="medium">
            Demo Mode
          </Txt>
          <Txt size={12} color={colors.inkMuted} style={{ lineHeight: 17 }}>
            Sample data on every screen. Nothing is sent to a server.
          </Txt>
        </View>
        <Switch
          value={demo}
          onValueChange={(v) => void setDemoMode(v)}
          accessibilityLabel="Demo Mode"
          trackColor={{ true: colors.recovery, false: colors.pressed }}
          thumbColor={colors.ink}
        />
      </Card>

      <SectionTitle>Heart rate sensor</SectionTitle>
      <SensorManager />

      <SectionTitle>Offline workouts</SectionTitle>
      <QueueCard />

      <Txt size={12} color={colors.inkMuted} style={{ textAlign: "center", marginTop: 8 }}>
        Helt {Constants.expoConfig?.version}
      </Txt>
    </Screen>
  );
}

type TestState = { kind: "idle" | "testing" } | { kind: "ok" | "failed"; message: string };

function ServerCard() {
  const savedUrl = useStore(settings, (s) => s.serverUrl);
  const savedToken = useStore(settings, (s) => s.token);
  const connected = useStore(settings, (s) => s.connected);
  const connectionError = useStore(settings, (s) => s.connectionError);
  const [url, setUrl] = useState(savedUrl);
  const [token, setToken] = useState("");
  const [state, setState] = useState<TestState>({ kind: "idle" });

  const test = async () => {
    setState({ kind: "testing" });
    try {
      const serverUrl = normalizeServerUrl(url);
      // The stored token goes only to the server it was saved for
      const next = token.trim() || (serverUrl === savedUrl ? savedToken : null);
      if (next && /\s/.test(next)) throw new Error("The API token must not contain spaces");
      const probe = createApi(() => ({ serverUrl, token: next }));
      const result = await probe.bootstrap(localDate());
      await saveConnection(serverUrl, next);
      setUrl(serverUrl);
      setToken("");
      setState({ kind: "ok", message: `Connected. Latest data from ${formatDay(result.latestDate)}.` });
      await loadData();
      await refresh();
    } catch (err) {
      setState({ kind: "failed", message: err instanceof Error ? err.message : "Connection failed" });
    }
  };

  return (
    <Card style={{ gap: 14 }}>
      <Field
        label="Server URL"
        value={url}
        onChangeText={setUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        textContentType="URL"
        maxLength={200}
      />
      <Field
        label="Personal API token"
        value={token}
        onChangeText={setToken}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        maxLength={500}
        placeholder={savedToken ? "Saved. Enter a new one to replace it" : "Paste your token"}
        hint="The MOBILE_API_KEY value set on your server. Stored in this phone's secure storage."
      />
      <Button
        label={state.kind === "testing" ? "Testing…" : "Test connection and save"}
        kind={connected ? "secondary" : "primary"}
        disabled={state.kind === "testing"}
        onPress={() => void test()}
      />
      {state.kind === "ok" && (
        <Txt size={13} weight="medium" color={colors.recoveryText} accessibilityLiveRegion="polite">
          {state.message}
        </Txt>
      )}
      {state.kind === "idle" && connectionError && <Notice tone="danger">{connectionError}</Notice>}
      {state.kind === "failed" && <Notice tone="danger">{state.message}</Notice>}
    </Card>
  );
}

function QueueCard() {
  const queue = useStore(data, (s) => s.queue);
  const syncing = useStore(data, (s) => s.syncing);
  const syncError = useStore(data, (s) => s.syncError);
  const mode = useStore(settings, modeOf);
  const target = useStore(settings, uploadTargetOf);
  /** Saved for a server other than the connected one */
  const isElsewhere = (q: QueuedWorkout) =>
    mode === "server" && q.destinationServerUrl !== null && !belongsTo(q, target);
  const sendable = queue.some((q) => belongsTo(q, target));

  return (
    <Card style={{ gap: 12 }}>
      {queue.length === 0 ? (
        <Txt size={14} color={colors.inkSecondary}>
          {mode === "server" ? "All workouts are synced." : "No workouts are waiting to sync."}
        </Txt>
      ) : (
        <>
          {queue.map((q) => (
            <View key={q.payload.clientId} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt size={14} weight="medium" numberOfLines={1}>
                  {q.payload.title}
                </Txt>
                <Txt size={12} color={q.status === "rejected" ? colors.danger : colors.inkMuted}>
                  {isElsewhere(q)
                    ? `Saved for ${q.destinationServerUrl}. Connect to that server to sync it, or send it here.`
                    : q.status === "rejected"
                      ? `The server refused it: ${q.lastError}`
                      : `${formatDay(q.payload.date)}, ${formatTime(q.payload.startedAt)}`}
                </Txt>
              </View>
              {isElsewhere(q) && (
                <Button
                  label="Send here"
                  compact
                  accessibilityLabel={`Send ${q.payload.title} to the connected server`}
                  onPress={async () => {
                    const ok = await confirm({
                      title: `Send ${q.payload.title} to ${target}?`,
                      message: `It was saved for ${q.destinationServerUrl} and will no longer be sent there.`,
                      action: "Send",
                    });
                    if (ok && target) await moveQueuedTo(target, q.payload.clientId);
                  }}
                />
              )}
              {(q.status === "rejected" || isElsewhere(q)) && (
                <Button
                  label="Delete"
                  kind="danger"
                  compact
                  accessibilityLabel={`Delete ${q.payload.title}`}
                  onPress={async () => {
                    const ok = await confirm({
                      title: `Delete ${q.payload.title}?`,
                      message: "This phone has no confirmation that a server saved it. Deleting cannot be undone.",
                      action: "Delete",
                      destructive: true,
                    });
                    if (ok) await discardQueued(q.payload.clientId);
                  }}
                />
              )}
            </View>
          ))}
          {mode === "server" ? (
            sendable && (
              <Button
                label={syncing ? "Syncing…" : "Sync pending workouts"}
                disabled={syncing}
                onPress={() => void syncQueue({ retryRejected: true }).then((sent) => (sent > 0 ? refresh() : undefined))}
              />
            )
          ) : (
            <Txt size={12} color={colors.inkMuted}>
              {mode === "demo" ? "Turn off Demo Mode to sync them." : "They sync once a server is connected."}
            </Txt>
          )}
        </>
      )}
      {syncError && mode === "server" && queue.length > 0 && <Notice tone="danger">{syncError}</Notice>}
    </Card>
  );
}
