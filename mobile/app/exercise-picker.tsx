import { useRouter } from "expo-router";
import { Check, Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, SectionList, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ModalHeader } from "@/components/Screen";
import { Button, Chip, Txt } from "@/components/ui";
import { formatDay } from "@/lib/dates";
import { exerciseKey, findExercise, MUSCLE_GROUPS, type MuscleGroup, searchExercises } from "@/lib/exercises";
import { useStore } from "@/lib/store";
import { colors, fonts, radius } from "@/lib/theme";
import { data } from "@/state/data";
import { deliverExercises } from "@/state/picker";

interface Row {
  name: string;
  detail: string;
}

export default function ExercisePicker() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const history = useStore(data, (s) => s.history);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const sections = useMemo(() => {
    const terms = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
    const logged = Object.entries(history)
      .filter(([, h]) => {
        const info = findExercise(h.title);
        if (group && info?.group !== group) return false;
        const haystack = `${h.title} ${info?.group ?? ""} ${info?.primary ?? ""}`.toLowerCase();
        return terms.every((t) => haystack.includes(t));
      })
      .sort(([, a], [, b]) => b.sessions[0].startedAt.localeCompare(a.sessions[0].startedAt));
    const known = new Set(logged.map(([key]) => key));
    const library = searchExercises(query, group).filter((e) => !known.has(exerciseKey(e.name)));
    return [
      {
        title: "Logged before",
        data: logged.map(([, h]): Row => {
          const info = findExercise(h.title);
          // The logged title is kept, so web charts stay one continuous line per lift
          return {
            name: h.title,
            detail: [info?.primary, `Last ${formatDay(h.sessions[0].date)}`].filter(Boolean).join(" · "),
          };
        }),
      },
      {
        title: "Library",
        data: library.map(
          (e): Row => ({
            name: e.name,
            detail: [e.primary, ...e.secondary.slice(0, 2)].join(", ") + ` · ${e.equipment}`,
          }),
        ),
      },
    ].filter((s) => s.data.length > 0);
  }, [history, query, group]);

  const custom = query.trim().replace(/\s+/g, " ").slice(0, 120);
  const exists = sections.some((s) => s.data.some((r) => exerciseKey(r.name) === exerciseKey(custom)));
  const toggle = (name: string) =>
    setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  const close = () => (router.canGoBack() ? router.back() : router.replace("/train"));
  const done = (names: string[]) => {
    deliverExercises(names);
    close();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ModalHeader title="Add exercise" onClose={close} />
      <View style={{ paddingTop: 12, gap: 10, paddingBottom: 10 }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name, muscle or equipment"
          placeholderTextColor={colors.inkMuted}
          accessibilityLabel="Search exercises"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={styles.search}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}
        >
          <Chip label="All" selected={group === null} onPress={() => setGroup(null)} />
          {MUSCLE_GROUPS.map((g) => (
            <Chip key={g} label={g} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.name}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled
        contentContainerStyle={{ paddingBottom: 24 }}
        extraData={picked}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Txt size={12} weight="semibold" color={colors.inkMuted}>
              {section.title}
            </Txt>
          </View>
        )}
        renderItem={({ item }) => {
          const on = picked.includes(item.name);
          return (
            <Pressable
              onPress={() => toggle(item.name)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.card }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Txt size={15} weight="medium">
                  {item.name}
                </Txt>
                <Txt size={12} color={colors.inkMuted}>
                  {item.detail}
                </Txt>
              </View>
              {on ? <Check size={20} color={colors.recoveryText} /> : <Plus size={20} color={colors.inkMuted} />}
            </Pressable>
          );
        }}
        ListFooterComponent={
          custom && !exists ? (
            <View style={{ padding: 16 }}>
              <Button label={`Add “${custom}”`} icon={Plus} onPress={() => done([...picked, custom])} />
            </View>
          ) : undefined
        }
      />
      {picked.length > 0 && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Button
            label={`Add ${picked.length} ${picked.length === 1 ? "exercise" : "exercises"}`}
            kind="primary"
            onPress={() => done(picked)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    marginHorizontal: 16,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.elevated,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: 14,
  },
  sectionHeader: { backgroundColor: colors.canvas, paddingHorizontal: 16, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
});
