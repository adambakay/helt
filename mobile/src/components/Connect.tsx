import { useRouter } from "expo-router";
import { View } from "react-native";
import { colors } from "@/lib/theme";
import { loadData, refresh } from "@/state/data";
import { updateSettings } from "@/state/settings";
import { Button, Card, Txt } from "./ui";

export async function setDemoMode(on: boolean): Promise<void> {
  await updateSettings({ demoMode: on, hrSimulator: on });
  await loadData();
  await refresh();
}

/** First-run choice: own server or sample data. */
export function ConnectCard() {
  const router = useRouter();
  return (
    <Card style={{ gap: 14, padding: 18 }}>
      <View style={{ gap: 6 }}>
        <Txt size={18} weight="semibold">
          Connect to your Helt server
        </Txt>
        <Txt size={14} color={colors.inkSecondary} style={{ lineHeight: 20 }}>
          Add your server address and API token to see your scores and sync workouts. You can also look around first with
          sample data.
        </Txt>
      </View>
      <Button label="Connect server" kind="primary" onPress={() => router.navigate("/settings")} />
      <Button label="Explore Demo Mode" onPress={() => void setDemoMode(true)} />
    </Card>
  );
}
