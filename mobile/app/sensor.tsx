import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { SensorManager } from "@/components/SensorManager";
import { Button, Txt } from "@/components/ui";

/** Sensor pairing as a sheet, so it can open over a running session. */
export default function SensorSheet() {
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 22, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Txt size={20} weight="semibold" accessibilityRole="header">
          Heart rate sensor
        </Txt>
        <Button label="Done" compact onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      </View>
      <SensorManager />
    </ScrollView>
  );
}
