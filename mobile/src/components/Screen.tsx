import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { type RefreshControlProps, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, space } from "@/lib/theme";
import { IconButton, Txt } from "./ui";

/** Scrolling page with the standard gutter. */
export function Screen({
  title,
  right,
  children,
  refreshControl,
  topInset = true,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  topInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{
        paddingTop: (topInset ? insets.top : 0) + 8,
        paddingBottom: 32,
        paddingHorizontal: space.gutter,
        gap: 12,
      }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={refreshControl}
    >
      {title && (
        <View style={styles.header}>
          <Txt size={28} weight="semibold" accessibilityRole="header">
            {title}
          </Txt>
          {right}
        </View>
      )}
      {children}
    </ScrollView>
  );
}

/** Title bar for modal screens. */
export function ModalHeader({ title, onClose, right }: { title: string; onClose: () => void; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.modalHeader, { paddingTop: insets.top + 4 }]}>
      <IconButton icon={X} label="Close" onPress={onClose} />
      <Txt size={16} weight="semibold" numberOfLines={1} style={styles.modalTitle} accessibilityRole="header">
        {title}
      </Txt>
      <View style={{ minWidth: 44, alignItems: "flex-end" }}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.canvas,
  },
  modalTitle: { flex: 1, textAlign: "center" },
});
