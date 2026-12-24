import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import type { LauncherBadges } from "@/lib/dashboard/badge-for-app";

export type { LauncherBadges };

const EMPTY_BADGES: LauncherBadges = {
  approvals: null,
  orders: null,
  stock: null,
};

export async function loadLauncherBadges(): Promise<LauncherBadges> {
  if (!isSupabaseConfigured()) return EMPTY_BADGES;

  try {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (claimsError || typeof userId !== "string") return EMPTY_BADGES;

    const { data: memberships, error: membershipError } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId);
    if (membershipError) return EMPTY_BADGES;

    const organizationIds = (memberships ?? []).map((row) => row.organization_id);
    if (organizationIds.length === 0) {
      return { approvals: 0, orders: 0, stock: 0 };
    }

    const { data: organizations, error: organizationError } = await supabase
      .from("organizations")
      .select("id")
      .in("id", organizationIds)
      .eq("is_archived", false);
    if (organizationError) return EMPTY_BADGES;

    const activeIds = (organizations ?? []).map((row) => row.id);
    if (activeIds.length === 0) {
      return { approvals: 0, orders: 0, stock: 0 };
    }

    const [approvalResult, orderResult, productResult, stockSnapshot] = await Promise.all([
      supabase
        .from("approval_requests")
        .select("id", { count: "exact", head: true })
        .in("organization_id", activeIds)
        .eq("status", "pending"),
      supabase
        .from("storefront_order_requests")
        .select("id", { count: "exact", head: true })
        .in("organization_id", activeIds)
        .eq("status", "new"),
      supabase
        .from("products")
        .select("id, reorder_level")
        .in("organization_id", activeIds)
        .eq("is_active", true)
        .limit(500),
      loadStockQuantities({ supabase, organizationIds: activeIds }).catch(() => ({
        quantities: new Map<string, number>(),
        complete: false,
        movementCount: 0,
      })),
    ]);

    const approvals = approvalResult.error ? null : (approvalResult.count ?? 0);
    const orders = orderResult.error ? null : (orderResult.count ?? 0);

    let stock: number | null = null;
    if (!productResult.error && stockSnapshot.complete) {
      stock = (productResult.data ?? []).filter((product) => {
        const quantity = stockSnapshot.quantities.get(product.id) ?? 0;
        return quantity <= Number(product.reorder_level ?? 0);
      }).length;
    }

    return { approvals, orders, stock };
  } catch {
    return EMPTY_BADGES;
  }
}

