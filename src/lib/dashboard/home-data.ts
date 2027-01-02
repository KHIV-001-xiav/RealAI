import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import {
  dateKeyInZone,
  summarizeCashBook,
  type CashBookEntry,
} from "@/lib/cash-book/totals";
import { resolveCurrency } from "@/lib/money/currency";
import type { MapPin } from "@/components/maps/delivery-map-inner";

export type HomeStory = {
  id: string;
  labelKey: "home.newOrder" | "home.lowStock" | "home.riderComing" | "home.supplierReplied";
  href: string;
  imagePath: string | null;
  icon: "orders" | "inventory" | "riders" | "suppliers";
};

export type NeedsYouItem = {
  id: string;
  title: string;
  titleKey?: string;
  titleVars?: Record<string, string | number>;
  detail: string;
  detailKey?: string;
  href: string;
  action: "Approve" | "Reorder" | "Track" | "Open";
};

export type HelperStatus = {
  id: string;
  nameKey: string;
  lineKey: string;
  lineVars?: Record<string, string | number>;
  tone: "ok" | "attention" | "idle";
};

export type HomeDashboardData = {
  currency: string;
  moneyIn: number;
  moneyOut: number;
  kept: number;
  hasSalesToday: boolean;
  cashUnavailable: boolean;
  stories: HomeStory[];
  needsYou: NeedsYouItem[];
  helpers: HelperStatus[];
  deliveryPins: MapPin[];
  notificationCount: number | null;
  badges: { approvals: number | null; orders: number | null; stock: number | null };
};

const EMPTY_HOME: HomeDashboardData = {
  currency: "UGX",
  moneyIn: 0,
  moneyOut: 0,
  kept: 0,
  hasSalesToday: false,
  cashUnavailable: false,
  stories: [],
  needsYou: [],
  helpers: [
    { id: "sales", nameKey: "home.helperSales", lineKey: "home.nothingWaiting", tone: "idle" },
    { id: "marketing", nameKey: "home.helperMarketing", lineKey: "home.addProductAdvert", tone: "idle" },
    { id: "stock", nameKey: "home.helperStock", lineKey: "home.nothingWaiting", tone: "idle" },
    { id: "money", nameKey: "home.helperMoney", lineKey: "home.noSalesYet", tone: "idle" },
    { id: "delivery", nameKey: "home.helperDelivery", lineKey: "home.noDeliveriesOut", tone: "idle" },
    { id: "supplies", nameKey: "home.helperSupplies", lineKey: "home.nothingWaiting", tone: "idle" },
  ],
  deliveryPins: [],
  notificationCount: null,
  badges: { approvals: null, orders: null, stock: null },
};

export async function loadHomeDashboardData(): Promise<HomeDashboardData> {
  if (!isSupabaseConfigured()) return EMPTY_HOME;

  try {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (claimsError || typeof userId !== "string") return EMPTY_HOME;

    const { data: memberships, error: membershipError } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId);
    if (membershipError) return EMPTY_HOME;

    const organizationIds = (memberships ?? []).map((row) => row.organization_id);
    if (organizationIds.length === 0) return { ...EMPTY_HOME, notificationCount: 0, badges: { approvals: 0, orders: 0, stock: 0 } };

    const { data: organizations, error: organizationError } = await supabase
      .from("organizations")
      .select("id, default_currency")
      .in("id", organizationIds)
      .eq("is_archived", false);
    if (organizationError) return EMPTY_HOME;

    const activeIds = (organizations ?? []).map((row) => row.id);
    if (activeIds.length === 0) return { ...EMPTY_HOME, notificationCount: 0, badges: { approvals: 0, orders: 0, stock: 0 } };

    const currency = resolveCurrency(organizations?.[0]?.default_currency);
    const todayKey = dateKeyInZone(new Date()) ?? new Date().toISOString().slice(0, 10);

    const [
      cashResult,
      orderResult,
      productResult,
      stockSnapshot,
      approvalResult,
      storeOrderResult,
      deliveryResult,
      purchaseResult,
      activityResult,
    ] = await Promise.all([
      supabase
        .from("cash_book_entries")
        .select("kind,amount,currency,occurred_on,receipt_status")
        .in("organization_id", activeIds)
        .eq("occurred_on", todayKey)
        .range(0, 999),
      supabase
        .from("orders")
        .select("id,status,payment_status,total_amount,currency,created_at")
        .in("organization_id", activeIds)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("products")
        .select("id,name,reorder_level,image_path", { count: "exact" })
        .in("organization_id", activeIds)
        .eq("is_active", true)
        .limit(500),
      loadStockQuantities({ supabase, organizationIds: activeIds }).catch(() => ({
        quantities: new Map<string, number>(),
        complete: false,
        movementCount: 0,
      })),
      supabase
        .from("approval_requests")
        .select("id,title,created_at", { count: "exact" })
        .in("organization_id", activeIds)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("storefront_order_requests")
        .select("id,request_number,customer_name,created_at,items", { count: "exact" })
        .in("organization_id", activeIds)
        .eq("status", "new")
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("delivery_jobs")
        .select("id,status,dropoff_landmark,dropoff_latitude,dropoff_longitude,order_id")
        .in("organization_id", activeIds)
        .in("status", ["waiting_for_rider", "picked_up"])
        .limit(20),
      supabase
        .from("purchase_orders")
        .select("id,po_number,status,product_name_snapshot,supplier_note")
        .in("organization_id", activeIds)
        .in("status", ["waiting_ok", "sent", "accepted", "no_reply"])
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("shop_activity")
        .select("id,kind,title,detail,href")
        .in("organization_id", activeIds)
        .eq("kind", "needs_you")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    let cashUnavailable = Boolean(cashResult.error);
    const cashEntries = (cashResult.data ?? []) as CashBookEntry[];
    if (!cashResult.error && cashEntries.length === 1000) {
      for (let offset = 1000; ; offset += 1000) {
        const page = await supabase
          .from("cash_book_entries")
          .select("kind,amount,currency,occurred_on,receipt_status")
          .in("organization_id", activeIds)
          .eq("occurred_on", todayKey)
          .range(offset, offset + 999);
        if (page.error) {
          cashUnavailable = true;
          cashEntries.length = 0;
          break;
        }
        const rows = page.data ?? [];
        cashEntries.push(...rows as CashBookEntry[]);
        if (rows.length < 1000) break;
      }
    }
    const paidOrderIds = (orderResult.data ?? [])
      .filter((order) => order.payment_status === "paid")
      .map((order) => order.id);
    const receiptLookup = paidOrderIds.length
      ? await supabase.from("cash_book_entries").select("order_id").in("order_id", paidOrderIds)
      : { data: [], error: null };
    if (receiptLookup.error) cashUnavailable = true;
    const linkedReceiptOrderIds = new Set((receiptLookup.data ?? []).map((row) => row.order_id));
    const orders = (orderResult.data ?? []).map((order) => ({
      id: order.id,
      status: order.status,
      payment_status: order.payment_status,
      total_amount: Number(order.total_amount ?? 0),
      currency: order.currency,
      created_at: order.created_at,
      has_cash_book_entry: receiptLookup.error ? order.payment_status === "paid" : linkedReceiptOrderIds.has(order.id),
    }));
    const todayCash = summarizeCashBook({
      entries: cashEntries,
      orders,
      currency,
      startKey: todayKey,
      endKey: todayKey,
    });

    const products = productResult.data ?? [];
    const lowStock = stockSnapshot.complete
      ? products.filter((product) => (stockSnapshot.quantities.get(product.id) ?? 0) <= Number(product.reorder_level ?? 0))
      : [];
    const newOrders = storeOrderResult.error ? [] : (storeOrderResult.data ?? []);
    const pendingApprovals = approvalResult.error ? [] : (approvalResult.data ?? []);
    const deliveries = deliveryResult.error ? [] : (deliveryResult.data ?? []);
    const purchases = purchaseResult.error ? [] : (purchaseResult.data ?? []);
    const supplierReplies = purchases.filter((row) => row.status === "accepted" || Boolean(row.supplier_note));

    const stories: HomeStory[] = [];
    for (const request of newOrders.slice(0, 2)) {
      stories.push({
        id: "order-" + request.id,
        labelKey: "home.newOrder",
        href: "/dashboard/orders",
        imagePath: null,
        icon: "orders",
      });
    }
    for (const product of lowStock.slice(0, 2)) {
      stories.push({
        id: "stock-" + product.id,
        labelKey: "home.lowStock",
        href: "/dashboard/inventory",
        imagePath: typeof product.image_path === "string" ? product.image_path : null,
        icon: "inventory",
      });
    }
    for (const job of deliveries.slice(0, 2)) {
      stories.push({
        id: "rider-" + job.id,
        labelKey: "home.riderComing",
        href: "/dashboard/riders",
        imagePath: null,
        icon: "riders",
      });
    }
    for (const purchase of supplierReplies.slice(0, 2)) {
      stories.push({
        id: "supplier-" + purchase.id,
        labelKey: "home.supplierReplied",
        href: "/dashboard/supplies",
        imagePath: null,
        icon: "suppliers",
      });
    }

    const needsYou: NeedsYouItem[] = [];
    for (const approval of pendingApprovals) {
      if (needsYou.length >= 3) break;
      needsYou.push({
        id: "approval-" + approval.id,
        title: approval.title,
        detail: "Waiting for your OK",
        detailKey: "home.waitingOk",
        href: "/dashboard/approvals",
        action: "Approve",
      });
    }
    for (const request of newOrders) {
      if (needsYou.length >= 3) break;
      needsYou.push({
        id: "order-" + request.id,
        title: "New order " + request.request_number,
        titleKey: "home.newOrderNumber",
        titleVars: { number: request.request_number },
        detail: request.customer_name || "Customer order",
        detailKey: request.customer_name ? undefined : "home.customerOrder",
        href: "/dashboard/orders",
        action: "Approve",
      });
    }
    for (const product of lowStock) {
      if (needsYou.length >= 3) break;
      needsYou.push({
        id: "stock-" + product.id,
        title: product.name + " is running low",
        titleKey: "home.runningLow",
        titleVars: { name: product.name },
        detail: "Reorder when you are ready",
        detailKey: "home.reorderWhenReady",
        href: "/dashboard/supplies",
        action: "Reorder",
      });
    }
    for (const job of deliveries) {
      if (needsYou.length >= 3) break;
      needsYou.push({
        id: "delivery-" + job.id,
        title: "Delivery on the way",
        titleKey: "home.deliveryOnWay",
        detail: job.dropoff_landmark || "Open riders to track it",
        detailKey: job.dropoff_landmark ? undefined : "home.openRiders",
        href: "/dashboard/riders",
        action: "Track",
      });
    }
    if (needsYou.length === 0 && !activityResult.error) {
      for (const row of activityResult.data ?? []) {
        if (needsYou.length >= 3) break;
        needsYou.push({
          id: "activity-" + row.id,
          title: row.title,
          detail: row.detail || "Open this to finish it.",
          detailKey: row.detail ? undefined : "home.finishThis",
          href: row.href || "/dashboard",
          action: "Open",
        });
      }
    }

    const deliveryPins: MapPin[] = deliveries
      .filter((job) => job.dropoff_latitude != null && job.dropoff_longitude != null)
      .map((job) => ({
        id: job.id,
        label: job.dropoff_landmark || "Delivery",
        point: {
          latitude: Number(job.dropoff_latitude),
          longitude: Number(job.dropoff_longitude),
        },
        color: "#22D3EE",
      }));

    const helpers: HelperStatus[] = [
      {
        id: "sales",
        nameKey: "home.helperSales",
        lineKey: newOrders.length ? (newOrders.length === 1 ? "home.newOrders" : "home.newOrdersMany") : "home.nothingWaiting",
        lineVars: newOrders.length ? { count: newOrders.length } : undefined,
        tone: newOrders.length ? "attention" : "ok",
      },
      {
        id: "marketing",
        nameKey: "home.helperMarketing",
        lineKey: products.length ? "home.readyAdvert" : "home.addProductAdvert",
        tone: products.length ? "ok" : "idle",
      },
      {
        id: "stock",
        nameKey: "home.helperStock",
        lineKey: !stockSnapshot.complete ? "home.stockNotReady" : lowStock.length ? (lowStock.length === 1 ? "home.itemsLow" : "home.itemsLowMany") : "home.nothingWaiting",
        lineVars: lowStock.length ? { count: lowStock.length } : undefined,
        tone: !stockSnapshot.complete ? "idle" : lowStock.length ? "attention" : "ok",
      },
      {
        id: "money",
        nameKey: "home.helperMoney",
        lineKey: todayCash.saleCount + todayCash.confirmedOrderCount > 0 ? "home.moneyOnWallet" : "home.noSalesYet",
        tone: todayCash.saleCount + todayCash.confirmedOrderCount > 0 ? "ok" : "idle",
      },
      {
        id: "delivery",
        nameKey: "home.helperDelivery",
        lineKey: deliveries.length ? (deliveries.length === 1 ? "home.deliveryOut" : "home.deliveriesOut") : "home.noDeliveriesOut",
        lineVars: deliveries.length ? { count: deliveries.length } : undefined,
        tone: deliveries.length ? "attention" : "ok",
      },
      {
        id: "supplies",
        nameKey: "home.helperSupplies",
        lineKey: purchases.length ? (purchases.length === 1 ? "home.supplyOpen" : "home.suppliesOpen") : "home.nothingWaiting",
        lineVars: purchases.length ? { count: purchases.length } : undefined,
        tone: purchases.length ? "attention" : "ok",
      },
    ];

    // Use exact database counts for the capped approval/order previews. Stock is
    // shown only when the complete active-product set fits within the 500-row read.
    const approvalsCount = approvalResult.error || approvalResult.count === null ? null : approvalResult.count;
    const ordersCount = storeOrderResult.error || storeOrderResult.count === null ? null : storeOrderResult.count;
    const stockCount = productResult.error || productResult.count === null || productResult.count > 500 || !stockSnapshot.complete
      ? null
      : lowStock.length;
    const notificationCount =
      approvalsCount == null && ordersCount == null
        ? null
        : (approvalsCount ?? 0) + (ordersCount ?? 0);

    return {
      currency,
      moneyIn: todayCash.moneyIn,
      moneyOut: todayCash.moneyOut,
      kept: todayCash.kept,
      hasSalesToday: todayCash.saleCount + todayCash.confirmedOrderCount > 0 || todayCash.moneyIn > 0,
      cashUnavailable,
      stories: stories.slice(0, 8),
      needsYou,
      helpers,
      deliveryPins,
      notificationCount,
      badges: { approvals: approvalsCount, orders: ordersCount, stock: stockCount },
    };
  } catch {
    return EMPTY_HOME;
  }
}
