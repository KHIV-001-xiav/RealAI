import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicSupplyView } from "@/lib/tokens/public-access";
import { SupplyActions } from "@/components/public-loop-forms";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function SupplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPublicToken(token) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_supply", { p_token: token });
  const supply = toPublicSupplyView(data);
  if (!supply) notFound();

  return (
    <main className="public-loop-page">
      <p className="eyebrow">SUPPLY ORDER</p>
      <h1>{supply.business_name}</h1>
      <p>Hello {supply.supplier_name}</p>
      <p>Order {supply.po_number}</p>
      <p>{supply.product_name} × {supply.quantity} {supply.unit}</p>
      {supply.unit_price != null && <p>Usual price: {supply.currency} {Number(supply.unit_price).toLocaleString("en-UG")}</p>}
      <SupplyActions token={token} status={supply.status} />
    </main>
  );
}
