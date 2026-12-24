import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "./ui";

export type MobileAppId =
  | "today"
  | "sell"
  | "money"
  | "customers"
  | "stock"
  | "orders"
  | "talk"
  | "approvals"
  | "storefront"
  | "riders"
  | "suppliers"
  | "supplies"
  | "plans"
  | "trade"
  | "settings";

export type LauncherApp = {
  id: MobileAppId;
  label: string;
  color: string;
  glyph: string;
  badge?: number | null;
};

export const MOBILE_APPS: LauncherApp[] = [
  { id: "sell", label: "Sell", color: "#1E6BFF", glyph: "S" },
  { id: "money", label: "Money", color: "#22D3EE", glyph: "M" },
  { id: "stock", label: "Stock", color: "#1E6BFF", glyph: "St" },
  { id: "orders", label: "Orders", color: "#3B82F6", glyph: "O" },
  { id: "customers", label: "Customers", color: "#2563EB", glyph: "C" },
  { id: "riders", label: "Riders", color: "#22D3EE", glyph: "R" },
  { id: "suppliers", label: "Suppliers", color: "#7C5CFF", glyph: "Su" },
  { id: "supplies", label: "Supplies", color: "#6366F1", glyph: "Sp" },
  { id: "approvals", label: "Needs OK", color: "#1E6BFF", glyph: "OK" },
  { id: "storefront", label: "My shop", color: "#22D3EE", glyph: "Sh" },
  { id: "plans", label: "Plans", color: "#7C5CFF", glyph: "P" },
  { id: "talk", label: "Talk", color: "#1E6BFF", glyph: "Xi" },
];

export function TalkHero({ onPress, listening }: { onPress: () => void; listening?: boolean }) {
  return (
    <View style={styles.hero}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Tap and tell XiAV what you need"
        style={[styles.mic, listening ? styles.micOn : null]}
      >
        <Text style={styles.micGlyph}>Talk</Text>
      </Pressable>
      <Text style={styles.heroTitle}>Tap and tell XiAV what you need</Text>
      <Text style={styles.heroCopy}>Speaking is the easiest way. You can also tap an app below.</Text>
    </View>
  );
}

export function AppLauncher({
  apps,
  onOpen,
}: {
  apps: LauncherApp[];
  onOpen: (id: MobileAppId) => void;
}) {
  return (
    <View style={styles.grid} accessibilityRole="menu">
      {apps.map((app) => {
        const showBadge = typeof app.badge === "number" && app.badge > 0;
        return (
          <Pressable
            key={app.id}
            onPress={() => onOpen(app.id)}
            accessibilityRole="button"
            accessibilityLabel={showBadge ? app.label + ", " + app.badge : app.label}
            style={styles.item}
          >
            <View style={[styles.icon, { backgroundColor: app.color }]}>
              <Text style={styles.iconGlyph}>{app.glyph}</Text>
              {showBadge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{app.badge! > 99 ? "99+" : String(app.badge)}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.label}>{app.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InnerAppBar({
  title,
  color,
  glyph,
  onBack,
}: {
  title: string;
  color: string;
  glyph: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.innerBar}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Home" style={styles.back}>
        <Text style={styles.backText}>‹</Text>
      </Pressable>
      <View style={[styles.innerIcon, { backgroundColor: color }]}>
        <Text style={styles.innerGlyph}>{glyph}</Text>
      </View>
      <Text style={styles.innerTitle}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 8, marginBottom: 18 },
  mic: {
    width: 108,
    height: 108,
    borderRadius: 54,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1E6BFF",
    borderWidth: 3,
    borderColor: "#22D3EE",
  },
  micOn: { borderWidth: 3, borderColor: "#8ff0d4" },
  micGlyph: { color: "#fff", fontSize: 36, fontWeight: "800" },
  heroTitle: { color: palette.text, fontSize: 20, fontWeight: "800", textAlign: "center" },
  heroCopy: { color: palette.muted, fontSize: 13, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  item: { width: "25%", alignItems: "center", marginBottom: 18, paddingHorizontal: 4, minHeight: 96 },
  icon: {
    width: 68,
    height: 68,
    minWidth: 64,
    minHeight: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  iconGlyph: { color: "#fff", fontSize: 26, fontWeight: "800" },
  badge: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: "#e03131",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  label: { marginTop: 8, color: palette.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
  innerBar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  backText: { color: palette.text, fontSize: 32, lineHeight: 34 },
  innerIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  innerGlyph: { color: "#fff", fontSize: 16, fontWeight: "800" },
  innerTitle: { color: palette.text, fontSize: 16, fontWeight: "800", flex: 1 },
});
