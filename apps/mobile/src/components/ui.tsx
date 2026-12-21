import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";

export const palette = {
  background: "#071426",
  surface: "#0D1D33",
  surfaceRaised: "#122742",
  surfaceSoft: "#172F4D",
  line: "rgba(151, 184, 224, 0.15)",
  text: "#F1F6FF",
  muted: "#93A8C5",
  subtle: "#6F86A5",
  blue: "#3989F5",
  blueLight: "#A7D2FF",
  cyan: "#48D5D5",
  green: "#66DAB6",
  amber: "#F3C36B",
  red: "#F28C91",
};

export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <Image
      source={require("../../assets/xiav-app-icon.webp")}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityLabel="XiAV"
    />
  );
}

export function BrandLogo({ width = 216 }: { width?: number }) {
  return (
    <Image
      source={require("../../assets/xiav-primary-logo.webp")}
      style={{ width, height: width * 0.54 }}
      contentFit="contain"
      accessibilityLabel="XiAV — Intelligence, Innovation, Impact"
    />
  );
}

export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function ActionButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  variant = "primary",
  compact = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: "primary" | "secondary" | "quiet" | "danger";
  compact?: boolean;
}) {
  const variantStyle = {
    primary: styles.button_primary,
    secondary: styles.button_secondary,
    quiet: styles.button_quiet,
    danger: styles.button_danger,
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        variantStyle,
        compact && styles.buttonCompact,
        (disabled || loading) && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? "#06172B" : palette.text} />
      ) : (
        <Text style={[styles.buttonText, variant === "primary" && styles.primaryButtonText]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  multiline = false,
  editable = true,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  multiline?: boolean;
  editable?: boolean;
  autoComplete?: TextInputProps["autoComplete"];
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.subtle}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        multiline={multiline}
        editable={editable}
        selectionColor={palette.cyan}
        style={[styles.input, multiline && styles.inputMultiline, !editable && styles.inputDisabled]}
      />
    </View>
  );
}

export function Badge({
  children,
  tone = "blue",
}: {
  children: React.ReactNode;
  tone?: "blue" | "green" | "amber" | "red" | "neutral";
}) {
  const badgeBackground = {
    blue: styles.badge_blue,
    green: styles.badge_green,
    amber: styles.badge_amber,
    red: styles.badge_red,
    neutral: styles.badge_neutral,
  }[tone];
  const badgeForeground = {
    blue: styles.badgeText_blue,
    green: styles.badgeText_green,
    amber: styles.badgeText_amber,
    red: styles.badgeText_red,
    neutral: styles.badgeText_neutral,
  }[tone];

  return <View style={[styles.badge, badgeBackground]}><Text style={[styles.badgeText, badgeForeground]}>{children}</Text></View>;
}

export function StatCard({
  label,
  value,
  detail,
  tone = "blue",
}: {
  label: string;
  value: string | number;
  detail?: string;
  tone?: "blue" | "cyan" | "green" | "amber";
}) {
  const dotStyle = {
    blue: styles.statDot_blue,
    cyan: styles.statDot_cyan,
    green: styles.statDot_green,
    amber: styles.statDot_amber,
  }[tone];

  return (
    <View style={styles.statCard}>
      <View style={[styles.statDot, dotStyle]} />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {detail ? <Text style={styles.statDetail}>{detail}</Text> : null}
    </View>
  );
}

export function SectionTitle({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionTitleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
      </View>
      {action}
    </View>
  );
}

export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyMark}><Text style={styles.emptyMarkText}>◇</Text></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDetail}>{detail}</Text>
      {action}
    </View>
  );
}

export function PageScroll({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.pageContent}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: palette.surface,
    borderColor: palette.line,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  button: { minHeight: 48, paddingHorizontal: 16, borderRadius: 13, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  button_primary: { backgroundColor: palette.cyan },
  button_secondary: { backgroundColor: palette.surfaceSoft, borderWidth: 1, borderColor: palette.line },
  button_quiet: { backgroundColor: "transparent", borderWidth: 1, borderColor: palette.line },
  button_danger: { backgroundColor: "rgba(242,140,145,0.12)", borderWidth: 1, borderColor: "rgba(242,140,145,0.3)" },
  buttonCompact: { minHeight: 39, paddingHorizontal: 12, borderRadius: 11 },
  buttonDisabled: { opacity: 0.52 },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  buttonText: { color: palette.text, fontSize: 14, fontWeight: "700" },
  primaryButtonText: { color: "#06172B" },
  fieldWrap: { gap: 7 },
  fieldLabel: { color: "#B7C8DE", fontSize: 12, fontWeight: "700", letterSpacing: 0.25 },
  input: { minHeight: 49, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(145,177,217,0.19)", backgroundColor: "#09182B", color: palette.text, fontSize: 15 },
  inputMultiline: { minHeight: 88, textAlignVertical: "top" },
  inputDisabled: { opacity: 0.55 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, borderWidth: 1 },
  badge_blue: { backgroundColor: "rgba(57,137,245,0.12)", borderColor: "rgba(57,137,245,0.26)" },
  badge_green: { backgroundColor: "rgba(102,218,182,0.1)", borderColor: "rgba(102,218,182,0.25)" },
  badge_amber: { backgroundColor: "rgba(243,195,107,0.1)", borderColor: "rgba(243,195,107,0.24)" },
  badge_red: { backgroundColor: "rgba(242,140,145,0.1)", borderColor: "rgba(242,140,145,0.24)" },
  badge_neutral: { backgroundColor: "rgba(147,168,197,0.08)", borderColor: palette.line },
  badgeText: { fontSize: 10, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.55 },
  badgeText_blue: { color: palette.blueLight },
  badgeText_green: { color: palette.green },
  badgeText_amber: { color: palette.amber },
  badgeText_red: { color: palette.red },
  badgeText_neutral: { color: palette.muted },
  statCard: { flex: 1, minWidth: 138, backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1, borderRadius: 16, padding: 14, gap: 7 },
  statDot: { width: 7, height: 7, borderRadius: 5 },
  statDot_blue: { backgroundColor: palette.blue },
  statDot_cyan: { backgroundColor: palette.cyan },
  statDot_green: { backgroundColor: palette.green },
  statDot_amber: { backgroundColor: palette.amber },
  statLabel: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  statValue: { color: palette.text, fontSize: 25, fontWeight: "800", letterSpacing: -0.8 },
  statDetail: { color: palette.subtle, fontSize: 10 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 5, marginBottom: 2 },
  sectionTitle: { color: palette.text, fontSize: 18, fontWeight: "800", letterSpacing: -0.45 },
  sectionDetail: { color: palette.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  emptyState: { alignItems: "center", paddingVertical: 28, paddingHorizontal: 12, gap: 9 },
  emptyMark: { width: 48, height: 48, borderRadius: 16, backgroundColor: "rgba(57,137,245,0.12)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(57,137,245,0.24)" },
  emptyMarkText: { color: palette.cyan, fontSize: 27 },
  emptyTitle: { color: palette.text, fontSize: 16, fontWeight: "800", textAlign: "center" },
  emptyDetail: { maxWidth: 290, color: palette.muted, fontSize: 12, lineHeight: 19, textAlign: "center" },
  pageContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 16 },
});
