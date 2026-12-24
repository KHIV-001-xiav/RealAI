import { NAV_ITEMS, type NavItemId } from "../copy/plain";

export const BUSINESS_TYPES = [
  "shop",
  "restaurant",
  "salon",
  "farm",
  "pharmacy",
  "wholesale",
  "services",
  "other",
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const ACCENTS = ["blue", "teal", "purple", "green", "gold"] as const;
export type Accent = (typeof ACCENTS)[number];

export const TEXT_SIZES = ["normal", "large"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const MAX_FAVOURITE_APPS = 8;

export const APP_IDS = NAV_ITEMS.map((item) => item.id);

export type VoicePreference = {
  lg?: string;
  en?: "female" | "male";
  sw?: "female" | "male";
};

export type NotificationPrefs = {
  new_orders: boolean;
  low_stock: boolean;
  deliveries: boolean;
  supplier_replies: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  new_orders: true,
  low_stock: true,
  deliveries: true,
  supplier_replies: true,
};

export const LUGANDA_SPEAKERS = [
  { name: "Namuli", gender: "female" as const },
  { name: "Kato", gender: "male" as const },
  { name: "Nakato", gender: "female" as const },
  { name: "Wasswa", gender: "male" as const },
  { name: "Babirye", gender: "female" as const },
  { name: "Kizza", gender: "male" as const },
  { name: "Ssemanda", gender: "male" as const },
  { name: "Nalukwago", gender: "female" as const },
];

export type ProfilePrefs = {
  displayName: string | null;
  avatarUrl: string | null;
  favouriteApps: string[];
  voicePreference: VoicePreference;
  accent: Accent;
  textSize: TextSize;
  notificationPrefs: NotificationPrefs;
  personalisationCardDismissed: boolean;
};

export type ShopBrand = {
  organizationId: string | null;
  shopName: string | null;
  logoUrl: string | null;
  businessType: BusinessType | null;
  role: string | null;
};

const GENERIC_NAMES = new Set([
  "shop",
  "my shop",
  "business",
  "my business",
  "store",
  "duka",
  "dduuka",
]);

export function isBusinessType(value: unknown): value is BusinessType {
  return typeof value === "string" && (BUSINESS_TYPES as readonly string[]).includes(value);
}

export function parseBusinessType(value: unknown): BusinessType | null {
  return isBusinessType(value) ? value : null;
}

export function parseAccent(value: unknown): Accent {
  return typeof value === "string" && (ACCENTS as readonly string[]).includes(value)
    ? (value as Accent)
    : "blue";
}

export function parseTextSize(value: unknown): TextSize {
  return value === "large" ? "large" : "normal";
}

export function parseFavouriteApps(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const apps: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    if (!(APP_IDS as readonly string[]).includes(item) || seen.has(item)) continue;
    seen.add(item);
    apps.push(item);
    if (apps.length >= MAX_FAVOURITE_APPS) break;
  }
  return apps;
}

export function parseVoicePreference(value: unknown): VoicePreference {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const prefs: VoicePreference = {};
  if (typeof source.lg === "string" && source.lg.trim()) prefs.lg = source.lg.trim();
  if (source.en === "female" || source.en === "male") prefs.en = source.en;
  if (source.sw === "female" || source.sw === "male") prefs.sw = source.sw;
  return prefs;
}

export function parseNotificationPrefs(value: unknown): NotificationPrefs {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return {
    new_orders: source.new_orders !== false,
    low_stock: source.low_stock !== false,
    deliveries: source.deliveries !== false,
    supplier_replies: source.supplier_replies !== false,
  };
}

export function chosenDisplayName(displayName: string | null | undefined): string | null {
  const value = displayName?.trim() ?? "";
  if (!value) return null;
  if (GENERIC_NAMES.has(value.toLowerCase())) return null;
  return value;
}

export function preferredPersonName(
  displayName: string | null | undefined,
  email: string | null | undefined,
  fallback = "there",
): string {
  const chosen = chosenDisplayName(displayName);
  if (chosen) return chosen;
  const local = email?.includes("@") ? email.split("@")[0]?.trim() : email?.trim();
  if (local && !GENERIC_NAMES.has(local.toLowerCase())) return local;
  return fallback;
}

export function shopInitials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const TYPE_APP_ORDER: Record<BusinessType, NavItemId[]> = {
  shop: ["sell", "orders", "inventory", "money", "customers", "storefront", "approvals", "supplies", "riders", "suppliers", "ai-team", "plans"],
  restaurant: ["sell", "orders", "inventory", "money", "supplies", "customers", "riders", "approvals", "storefront", "suppliers", "ai-team", "plans"],
  salon: ["sell", "customers", "orders", "money", "storefront", "approvals", "inventory", "ai-team", "supplies", "riders", "suppliers", "plans"],
  farm: ["inventory", "supplies", "money", "orders", "sell", "suppliers", "customers", "approvals", "riders", "storefront", "ai-team", "plans"],
  pharmacy: ["inventory", "sell", "orders", "customers", "money", "approvals", "supplies", "storefront", "suppliers", "riders", "ai-team", "plans"],
  wholesale: ["supplies", "inventory", "orders", "money", "customers", "suppliers", "sell", "approvals", "riders", "storefront", "ai-team", "plans"],
  services: ["customers", "sell", "money", "orders", "storefront", "approvals", "ai-team", "inventory", "riders", "supplies", "suppliers", "plans"],
  other: ["sell", "money", "inventory", "orders", "customers", "riders", "suppliers", "supplies", "approvals", "storefront", "plans", "ai-team"],
};

const TYPE_HELPER_ORDER: Record<BusinessType, string[]> = {
  shop: ["sales", "stock", "money", "marketing", "delivery", "supplies"],
  restaurant: ["sales", "stock", "supplies", "money", "delivery", "marketing"],
  salon: ["sales", "money", "marketing", "stock", "delivery", "supplies"],
  farm: ["stock", "supplies", "money", "sales", "delivery", "marketing"],
  pharmacy: ["stock", "sales", "money", "supplies", "marketing", "delivery"],
  wholesale: ["supplies", "stock", "sales", "money", "delivery", "marketing"],
  services: ["sales", "money", "marketing", "delivery", "stock", "supplies"],
  other: ["sales", "marketing", "stock", "money", "delivery", "supplies"],
};

export function orderAppsForHome(input: {
  favouriteApps?: string[] | null;
  businessType?: BusinessType | null;
}): NavItemId[] {
  const favourites = parseFavouriteApps(input.favouriteApps ?? []);
  const typeOrder = TYPE_APP_ORDER[input.businessType ?? "other"] ?? TYPE_APP_ORDER.other;
  const rest = typeOrder.filter((id) => !favourites.includes(id));
  const extras = APP_IDS.filter((id) => !favourites.includes(id) && !rest.includes(id));
  return [...favourites, ...rest, ...extras] as NavItemId[];
}

export function orderHelpersForBusiness<T extends { id: string }>(
  helpers: T[],
  businessType?: BusinessType | null,
): T[] {
  const order = TYPE_HELPER_ORDER[businessType ?? "other"] ?? TYPE_HELPER_ORDER.other;
  return [...helpers].sort((left, right) => {
    const leftIndex = order.indexOf(left.id);
    const rightIndex = order.indexOf(right.id);
    return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex);
  });
}

export function businessWordKey(businessType?: BusinessType | null): string {
  const type = businessType ?? "other";
  return "profile.place." + type;
}

export function emptyProfilePrefs(): ProfilePrefs {
  return {
    displayName: null,
    avatarUrl: null,
    favouriteApps: [],
    voicePreference: {},
    accent: "blue",
    textSize: "normal",
    notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
    personalisationCardDismissed: false,
  };
}

export function profileFromRow(row: Record<string, unknown> | null | undefined): ProfilePrefs {
  if (!row) return emptyProfilePrefs();
  return {
    displayName: typeof row.display_name === "string" ? row.display_name : null,
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : null,
    favouriteApps: parseFavouriteApps(row.favourite_apps),
    voicePreference: parseVoicePreference(row.voice_preference),
    accent: parseAccent(row.accent),
    textSize: parseTextSize(row.text_size),
    notificationPrefs: parseNotificationPrefs(row.notification_prefs),
    personalisationCardDismissed: row.personalisation_card_dismissed === true,
  };
}

export function canEditShopBrand(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

export function isPublicStorageUrl(url: string, bucket: "avatars" | "shop-logos"): boolean {
  if (!url || url.length > 500) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return parsed.pathname.includes("/storage/v1/object/public/" + bucket + "/");
  } catch {
    return false;
  }
}
