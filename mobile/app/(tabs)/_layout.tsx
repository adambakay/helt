import { Tabs } from "expo-router/js-tabs";
import { Activity, Dumbbell, House, Settings } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SessionBar } from "@/components/SessionBar";
import { Txt } from "@/components/ui";
import { colors } from "@/lib/theme";

const TABS = {
  index: { title: "Home", Icon: House },
  train: { title: "Train", Icon: Dumbbell },
  live: { title: "Live", Icon: Activity },
  settings: { title: "Settings", Icon: Settings },
} as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: "none", sceneStyle: { backgroundColor: colors.canvas } }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <View>
          <SessionBar />
          <View
            accessibilityRole="tablist"
            style={{
              flexDirection: "row",
              backgroundColor: colors.canvas,
              borderTopWidth: 1,
              borderTopColor: colors.line,
              paddingBottom: Math.max(insets.bottom - 6, 6),
            }}
          >
            {state.routes.map((route, i) => {
              const tab = TABS[route.name as keyof typeof TABS];
              if (!tab) return null;
              const focused = state.index === i;
              const color = focused ? colors.ink : colors.inkMuted;
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.title}
                  accessibilityState={{ selected: focused }}
                  onPress={() => {
                    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                    if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                  }}
                  style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 3 }}
                >
                  <tab.Icon size={21} color={color} strokeWidth={focused ? 2.2 : 1.8} />
                  <Txt size={11} weight="medium" color={color} maxFontSizeMultiplier={1.2}>
                    {tab.title}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="train" />
      <Tabs.Screen name="live" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
