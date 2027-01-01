import type { LucideIcon } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import {
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { colors, fonts, radius, TOUCH } from "@/lib/theme";

type Weight = keyof typeof fonts;

export function Txt({
  size = 14,
  weight = "regular",
  color = colors.ink,
  style,
  ...rest
}: TextProps & { size?: number; weight?: Weight; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        { fontFamily: fonts[weight], fontSize: size, color, fontVariant: ["tabular-nums"] },
        size >= 20 && { letterSpacing: -0.02 * size },
        style,
      ]}
    />
  );
}

/** Press feedback for every tappable surface: 3% scale on press-in, no movement with reduced motion. */
export function Press({
  children,
  style,
  disabled,
  ...rest
}: Omit<PressableProps, "style" | "children"> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      pressRetentionOffset={16}
      {...rest}
      disabled={disabled}
      accessibilityState={{ disabled: Boolean(disabled), ...rest.accessibilityState }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
    >
      <Animated.View
        style={[
          styles.press,
          style,
          disabled && { opacity: 0.45 },
          pressed && (reduced ? { opacity: 0.7 } : { transform: [{ scale: 0.97 }] }),
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type ButtonKind = "primary" | "secondary" | "danger" | "plain";

const buttonInk: Record<ButtonKind, string> = {
  primary: colors.canvas,
  secondary: colors.ink,
  danger: colors.danger,
  plain: colors.inkSecondary,
};

export function Button({
  label,
  onPress,
  kind = "secondary",
  icon: Icon,
  disabled,
  compact,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: LucideIcon;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const ink = buttonInk[kind];
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={compact ? 6 : 0}
      style={[
        styles.button,
        compact && styles.buttonCompact,
        kind === "primary" && { backgroundColor: colors.ink },
        kind === "secondary" && { backgroundColor: colors.elevated, borderColor: colors.line, borderWidth: 1 },
        kind === "danger" && { backgroundColor: colors.dangerSoft },
        style,
      ]}
    >
      {Icon && <Icon size={compact ? 14 : 16} color={ink} strokeWidth={2} />}
      <Txt size={compact ? 13 : 15} weight="semibold" color={ink} numberOfLines={1}>
        {label}
      </Txt>
    </Press>
  );
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  color = colors.inkSecondary,
  size = 20,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
}) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityLabel={label} style={styles.iconButton}>
      <Icon size={size} color={color} strokeWidth={1.9} />
    </Press>
  );
}

export function Tag({ label, color, soft }: { label: string; color: string; soft: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: soft }]}>
      <Txt size={11} weight="semibold" color={color} numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** Mutually exclusive options as pills. */
export function Segments<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[styles.segment, selected && { backgroundColor: colors.ink }]}
          >
            <Txt size={14} weight="semibold" color={selected ? colors.canvas : colors.inkSecondary}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      style={[styles.chip, selected && { backgroundColor: colors.ink, borderColor: colors.ink }]}
    >
      <Txt size={13} weight="medium" color={selected ? colors.canvas : colors.inkSecondary}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function Field({ label, hint, style, ...rest }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt size={13} weight="medium" color={colors.inkSecondary}>
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.inkMuted}
        selectionColor={colors.recovery}
        {...rest}
        style={[styles.input, style]}
      />
      {hint && (
        <Txt size={12} color={colors.inkMuted}>
          {hint}
        </Txt>
      )}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Txt size={16} weight="semibold" accessibilityRole="header">
        {children}
      </Txt>
      {right}
    </View>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "danger"; children: string }) {
  return (
    <View
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      style={[styles.notice, tone === "danger" && { backgroundColor: colors.dangerSoft }]}
    >
      <Txt size={13} color={tone === "danger" ? "#ff8f8b" : colors.inkSecondary} style={{ lineHeight: 18 }}>
        {children}
      </Txt>
    </View>
  );
}

/** Re-renders on an interval for clocks. All durations derive from timestamps, never from ticks. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}

const styles = StyleSheet.create({
  press: {
    transform: [{ scale: 1 }],
    transitionProperty: ["transform", "opacity"],
    transitionDuration: "120ms",
    transitionTimingFunction: "ease-out",
  } as ViewStyle,
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 14,
  },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonCompact: { minHeight: 34, paddingHorizontal: 12, gap: 6, borderRadius: radius.sm },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  tag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  segments: {
    flexDirection: "row",
    backgroundColor: colors.elevated,
    borderRadius: radius.pill,
    padding: 4,
  },
  segment: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.elevated,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sectionTitle: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  notice: { backgroundColor: colors.elevated, borderRadius: radius.md, padding: 12 },
});
