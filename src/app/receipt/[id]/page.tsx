import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicReceiptView } from "@/lib/tokens/public-access";
import { PrintReceiptButton } from "@/components/public-loop-forms";
import { formatMoney } from "@/lib/money/currency";
import { I18nProvider } from "@/components/i18n-provider";
import { LanguageGlobe } from "@/components/language-picker";
import { getPublicPageMessages } from "@/lib/i18n/server";
import { ShopMark } from "@/components/person-avatar";

export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

function money(amount: number, currency: string) {
  return formatMoney(amount, currency);
}

function paymentLabel(status: string, messages: Awaited<ReturnType<typeof getPublicPageMessages>>["messages"]) {
  const key = status.replaceAll("_", "").replaceAll(" ", "");
  if (status === "unpaid") return messages.public.unpaid;
  if (status === "paid") return messages.public.paid;
  if (status === "partially_paid" || key === "partiallypaid") return messages.public.partial;
  if (status === "refunded") return messages.public.refunded;
  if (status === "under_review") return messages.public.review;
  return status.replaceAll("_", " ");
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPublicToken(id) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_receipt", { p_token: id });
  const receipt = toPublicReceiptView(data);
  if (!receipt) notFound();
  const { locale, messages } = await getPublicPageMessages(receipt.shop_locale);

  return (
    <I18nProvider locale={locale}>
      <main className="public-loop-page receipt-page">
        <div className="public-language"><LanguageGlobe publicPage /></div>
        <p className="eyebrow">{messages.public.receipt}</p>
        <div className="public-shop-brand">
          <ShopMark name={receipt.business_name} logoUrl={receipt.shop_logo_url} />
          <h1>{receipt.business_name}</h1>
        </div>
        <p>{messages.public.receiptNumber.replace("{number}", receipt.receipt_number)}</p>
        <p className="muted">{messages.public.sale.replace("{number}", receipt.order_number)}</p>
        <table className="receipt-table">
          <thead><tr><th>{messages.public.item}</th><th>{messages.public.qty}</th><th>{messages.public.price}</th><th>{messages.public.total}</th></tr></thead>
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
        <p className="receipt-total">{messages.public.totalAmount.replace("{amount}", money(Number(receipt.total_amount), receipt.currency))}</p>
        <p>{messages.public.payment.replace("{status}", paymentLabel(receipt.payment_status, messages))}</p>
        <PrintReceiptButton />
      </main>
    </I18nProvider>
  );
}
