import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import { DashboardShell } from "@/components/dashboard-shell";
import { PaymentsSettingsPanel } from "@/components/payments-settings-panel";
import { resolveCurrency } from "@/lib/money/currency";
import { preferredPersonName } from "@/lib/profile/prefs";

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const claims = auth?.claims;
  if (authError || !claims?.sub) redirect("/login");

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const [profile, memberships] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("organization_members").select("organization_id,role").eq("user_id", userId).order("created_at"),
  ]);

  const memberRows = memberships.data ?? [];
  const ids = memberRows.map((row) => row.organization_id);
  const { data: organizationRows } = ids.length
    ? await supabase.from("organizations").select("id,name,default_currency").in("id", ids).eq("is_archived", false)
    : { data: [] };

  const workspaces = (organizationRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    currency: resolveCurrency(row.default_currency),
    role: memberRows.find((member) => member.organization_id === row.id)?.role ?? "member",
  }));

  let serviceAvailable = true;
  let connections: Array<{
    organization_id: string;
    environment: "sandbox" | "live";
    status: "active" | "disabled";
    enabled: boolean;
    consumer_key_hint: string;
    created_at: string;
  }> = [];

  try {
    if (ids.length) {
      const admin = createPaymentAdminClient();
      const { data, error } = await admin
        .from("payment_connections")
        .select("organization_id,environment,status,enabled,consumer_key_hint,created_at")
        .in("organization_id", ids)
        .eq("provider", "pesapal")
        .order("created_at", { ascending: false });
      if (error) throw error;
      connections = (data ?? []) as typeof connections;
    } else {
      // Still check that the platform service key exists before presenting setup as available.
      createPaymentAdminClient();
    }
  } catch {
    serviceAvailable = false;
  }

  const { data: orderRows } = ids.length
    ? await supabase
        .from("orders")
        .select("id,organization_id,order_number,status,payment_status,total_amount,currency,customer_id,created_at")
        .in("organization_id", ids)
        .in("status", ["confirmed", "processing"])
        .eq("payment_status", "unpaid")
        .gt("total_amount", 0)
        .order("created_at", { ascending: false })
        .limit(100)
    : { data: [] };

  const customerIds = Array.from(new Set((orderRows ?? []).map((row) => row.customer_id).filter(Boolean))) as string[];
  const { data: customerRows } = customerIds.length
    ? await supabase.from("customers").select("id,name").in("id", customerIds)
    : { data: [] };
  const customerNames = new Map((customerRows ?? []).map((customer) => [customer.id, customer.name]));

  const orders = (orderRows ?? []).map((order) => ({
    id: order.id,
    organization_id: order.organization_id,
    order_number: order.order_number,
    status: order.status,
    total_amount: Number(order.total_amount),
    currency: resolveCurrency(order.currency),
    customer_name: order.customer_id ? customerNames.get(order.customer_id) ?? "Customer" : "Customer",
    created_at: order.created_at,
  }));

  const displayName = preferredPersonName(profile.data?.display_name, email);
  return (
    <DashboardShell email={email} displayName={displayName} activeSection="payments">
      <PaymentsSettingsPanel
        workspaces={workspaces}
        connections={connections}
        orders={orders}
        serviceAvailable={serviceAvailable}
      />
    </DashboardShell>
  );
}
