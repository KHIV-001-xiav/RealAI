import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "./ui";

export type MobileAppId =
  | "today"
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
  { id: "today", label: "Today", color: "#2F80ED", glyph: "T" },
  { id: "money", label: "Money", color: "#12B886", glyph: "M" },
  { id: "customers", label: "Customers", color: "#F08C00", glyph: "C" },
  { id: "stock", label: "Stock", color: "#7048E8", glyph: "S" },
  { id: "orders", label: "Orders", color: "#E03131", glyph: "O" },
  { id: "talk", label: "Talk to XiAV", color: "#0CA678", glyph: "Xi" },
  { id: "approvals", label: "Needs OK", color: "#F59F00", glyph: "OK" },
  { id: "storefront", label: "My shop", color: "#1C7ED6", glyph: "Sh" },
  { id: "riders", label: "Riders", color: "#1098AD", glyph: "R" },
  { id: "suppliers", label: "Suppliers", color: "#D6336C", glyph: "Su" },
  { id: "supplies", label: "Supplies", color: "#5C7CFA", glyph: "Sp" },
  { id: "plans", label: "Plans", color: "#845EF7", glyph: "P" },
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
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0CA678",
  },
  micOn: { borderWidth: 3, borderColor: "#8ff0d4" },
  micGlyph: { color: "#fff", fontSize: 36, fontWeight: "800" },
  heroTitle: { color: palette.text, fontSize: 20, fontWeight: "800", textAlign: "center" },
  heroCopy: { color: palette.muted, fontSize: 13, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  item: { width: "33.33%", alignItems: "center", marginBottom: 18, paddingHorizontal: 4, minHeight: 96 },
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
