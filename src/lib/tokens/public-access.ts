export const PUBLIC_TOKEN_PATTERN = /^[a-f0-9]{32,80}$/;

export function isPublicToken(value: string | null | undefined): boolean {
  return typeof value === "string" && PUBLIC_TOKEN_PATTERN.test(value);
}

export function newPublicToken(): string {
  return (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");
}

export type PublicReceiptView = {
  receipt_number: string;
  business_name: string;
  order_number: string;
  payment_status: string;
  currency: string;
  total_amount: number;
  created_at: string;
  items: Array<{ name: string; quantity: number; unit_price: number; line_total: number }>;
  shop_locale?: string | null;
  shop_logo_url?: string | null;
};

export type PublicTrackView = {
  business_name: string;
  order_number: string;
  status: string;
  payment_status: string;
  needs_delivery: boolean;
  receipt_sent: boolean;
  buyer_confirmed: boolean;
  disputed: boolean;
  delivery_status: string | null;
  items: Array<{ name: string; quantity: number }>;
  shop_landmark: string | null;
  shop_latitude: number | null;
  shop_longitude: number | null;
  shop_locale?: string | null;
  shop_logo_url?: string | null;
};

export type PublicDeliveryView = {
  business_name: string;
  order_number: string;
  status: string;
  pickup_landmark: string | null;
  dropoff_landmark: string | null;
  item_count: number;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  dropoff_latitude: number | null;
  dropoff_longitude: number | null;
  rider_latitude: number | null;
  rider_longitude: number | null;
  shop_locale?: string | null;
  shop_logo_url?: string | null;
};

export type PublicSupplyView = {
  business_name: string;
  supplier_name: string;
  po_number: string;
  status: string;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  currency: string;
  expected_delivery_date: string | null;
  shop_locale?: string | null;
  shop_logo_url?: string | null;
};

const RECEIPT_KEYS = [
  "receipt_number", "business_name", "order_number", "payment_status",
  "currency", "total_amount", "created_at", "items", "shop_locale", "shop_logo_url",
] as const;

const TRACK_KEYS = [
  "business_name", "order_number", "status", "payment_status", "needs_delivery",
  "receipt_sent", "buyer_confirmed", "disputed", "delivery_status", "items",
  "shop_landmark", "shop_latitude", "shop_longitude", "shop_locale", "shop_logo_url",
] as const;

const DELIVERY_KEYS = [
  "business_name", "order_number", "status", "pickup_landmark",
  "dropoff_landmark", "item_count", "pickup_latitude", "pickup_longitude",
  "dropoff_latitude", "dropoff_longitude", "rider_latitude", "rider_longitude", "shop_locale", "shop_logo_url",
] as const;

const SUPPLY_KEYS = [
  "business_name", "supplier_name", "po_number", "status", "product_name",
  "quantity", "unit", "unit_price", "currency", "expected_delivery_date", "shop_locale", "shop_logo_url",
] as const;

function pickAllowed<T extends Record<string, unknown>>(
  raw: unknown,
  keys: readonly string[],
): T | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const view: Record<string, unknown> = {};
  for (const key of keys) {
    if (key in source) view[key] = source[key];
  }
  return view as T;
}

export function toPublicReceiptView(raw: unknown): PublicReceiptView | null {
  return pickAllowed<PublicReceiptView>(raw, RECEIPT_KEYS);
}

export function toPublicTrackView(raw: unknown): PublicTrackView | null {
  return pickAllowed<PublicTrackView>(raw, TRACK_KEYS);
}

export function toPublicDeliveryView(raw: unknown): PublicDeliveryView | null {
  return pickAllowed<PublicDeliveryView>(raw, DELIVERY_KEYS);
}

export function toPublicSupplyView(raw: unknown): PublicSupplyView | null {
  return pickAllowed<PublicSupplyView>(raw, SUPPLY_KEYS);
}

export function publicViewLeaksPrivateFields(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const keys = Object.keys(raw as Record<string, unknown>);
  const banned = [
    "organization_id", "customer_id", "email", "cost_price",
    "receipt_token", "track_token", "notes", "created_by",
    "customer_phone", "customer_email",
  ];
  return banned.some((key) => keys.includes(key));
}
