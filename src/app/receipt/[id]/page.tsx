import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicReceiptView } from "@/lib/tokens/public-access";
import { PrintReceiptButton } from "@/components/public-loop-forms";

export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-UG", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return currency + " " + Math.round(amount).toLocaleString("en-UG");
  }
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPublicToken(id) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_receipt", { p_token: id });
  const receipt = toPublicReceiptView(data);
  if (!receipt) notFound();

  return (
    <main className="public-loop-page receipt-page">
      <p className="eyebrow">RECEIPT</p>
      <h1>{receipt.business_name}</h1>
      <p>Receipt {receipt.receipt_number}</p>
      <p className="muted">Sale {receipt.order_number}</p>
      <table className="receipt-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
        <tbody>
          {receipt.items.map((item, index) => (
            <tr key={index}>
              <td>{item.name}</td>
              <td>{item.quantity}</td>
              <td>{money(Number(item.unit_price), receipt.currency)}</td>
              <td>{money(Number(item.line_total), receipt.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="receipt-total">Total {money(Number(receipt.total_amount), receipt.currency)}</p>
      <p>Payment: {receipt.payment_status.replace("_", " ")}</p>
      <PrintReceiptButton />
    </main>
  );
}
