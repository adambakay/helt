import { Battery, Bluetooth, Heart } from "lucide-react-native";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Switch, View } from "react-native";
import { useStore } from "@/lib/store";
import { colors } from "@/lib/theme";
import { connectSensor, disconnectSensor, hr, scanSensors, stopScan } from "@/state/hr";
import { settings, updateSettings } from "@/state/settings";
import { Button, Card, Notice, Txt } from "./ui";

const STATUS: Record<string, string> = {
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Signal lost. Reconnecting…",
};

/** Pairing, live reading and the simulator. Used on the Settings tab and in the sensor sheet. */
export function SensorManager() {
  const ble = useStore(hr, (s) => s.ble);
  const bpm = useStore(hr, (s) => s.bpm);
  const source = useStore(hr, (s) => s.source);
  const simulator = useStore(settings, (s) => s.hrSimulator);
  const demo = useStore(settings, (s) => s.demoMode);
  useEffect(() => stopScan, []);

  const { device } = ble;
  return (
    <Card style={{ gap: 14 }}>
      {device ? (
        <View style={{ gap: 12 }}>
          <View style={styles.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt size={15} weight="semibold" numberOfLines={1}>
                {device.name}
              </Txt>
              <Txt size={13} color={ble.status === "connected" ? colors.recoveryText : colors.mustard}>
                {ble.contactLost ? "No skin contact. Adjust the sensor" : STATUS[ble.status]}
              </Txt>
            </View>
            {ble.battery !== null && (
              <View style={[styles.row, { gap: 4 }]} accessible accessibilityLabel={`Battery ${ble.battery} percent`}>
                <Battery size={16} color={ble.battery <= 15 ? colors.danger : colors.inkMuted} />
                <Txt size={13} color={ble.battery <= 15 ? colors.danger : colors.inkSecondary}>
                  {ble.battery}%
                </Txt>
              </View>
            )}
            <View style={[styles.row, { gap: 5 }]}>
              <Heart size={15} color={colors.danger} fill={source === "sensor" ? colors.danger : "none"} />
              <Txt size={20} weight="semibold">
                {source === "sensor" && bpm !== null ? bpm : "––"}
              </Txt>
            </View>
          </View>
          <Button label={ble.status === "connected" ? "Disconnect" : "Stop trying"} onPress={() => void disconnectSensor()} />
        </View>
      ) : ble.status === "unavailable" ? (
        <Notice>
          Bluetooth sensors need the installed Helt app. Expo Go, simulators and the web preview can use the heart rate
          simulator below.
        </Notice>
      ) : (
        <View style={{ gap: 12 }}>
          <Txt size={13} color={colors.inkSecondary} style={{ lineHeight: 19 }}>
            Works with sensors that broadcast standard Bluetooth heart rate: Fitbit Air, Polar, Garmin, Amazfit and
            chest straps. Turn on heart rate broadcast on a watch or band first.
          </Txt>
          {ble.found.map((sensor) => (
            <View key={sensor.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Txt size={15} weight="medium" numberOfLines={1}>
                  {sensor.name}
                </Txt>
                {sensor.rssi !== null && (
                  <Txt size={12} color={colors.inkMuted}>
                    {sensor.rssi > -65 ? "Strong signal" : sensor.rssi > -82 ? "Fair signal" : "Weak signal"}
                  </Txt>
                )}
              </View>
              <Button label="Connect" compact kind="primary" onPress={() => void connectSensor(sensor)} accessibilityLabel={`Connect ${sensor.name}`} />
            </View>
          ))}
          {ble.status === "scanning" ? (
            <View style={[styles.row, { minHeight: 48 }]}>
              <ActivityIndicator color={colors.inkSecondary} />
              <Txt size={14} color={colors.inkSecondary} style={{ flex: 1 }}>
                Looking for sensors…
              </Txt>
              <Button label="Stop" compact onPress={stopScan} />
            </View>
          ) : (
            <Button label="Scan for sensors" icon={Bluetooth} onPress={() => void scanSensors()} />
          )}
        </View>
      )}
      {ble.error && <Notice tone="danger">{ble.error}</Notice>}

      <View style={styles.divider} />
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={15} weight="medium">
            Heart rate simulator
          </Txt>
          <Txt size={12} color={colors.inkMuted} style={{ lineHeight: 17 }}>
            {demo
              ? "Generates a realistic reading when no sensor is connected."
              : "Generates a realistic reading when no sensor is connected. Simulated heart rate is never sent to your server."}
          </Txt>
        </View>
        <Switch
          value={simulator}
          onValueChange={(v) => void updateSettings({ hrSimulator: v })}
          accessibilityLabel="Heart rate simulator"
          trackColor={{ true: colors.recovery, false: colors.pressed }}
          thumbColor={colors.ink}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  divider: { height: 1, backgroundColor: colors.line },
});
