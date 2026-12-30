"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import type { PaymentReportDraft, ReconciliationProvider } from "@/lib/payments/reconciliation";

type ActionResult = { ok: boolean; message: string; inserted?: number; duplicates?: number };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVIDERS: ReconciliationProvider[] = ["mtn_momo", "airtel_money", "bank", "cash", "other"];
const WRITABLE_ROLES = ["owner", "admin", "manager", "staff"];

async function requireSignedIn() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "XiAV is not connected to its business database." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") {
    return { ok: false as const, message: "Your session has expired. Sign in again." };
  }
  return { ok: true as const, supabase, userId };
}

async function verifyWorkspaceWriteAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  if (!UUID_PATTERN.test(organizationId)) return false;
  const [{ data: membership }, { data: organization }] = await Promise.all([
    supabase.from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("organizations")
      .select("is_archived")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);
  return Boolean(
    membership && WRITABLE_ROLES.includes(membership.role) && organization?.is_archived === false,
  );
}

function isProvider(value: string): value is ReconciliationProvider {
  return PROVIDERS.includes(value as ReconciliationProvider);
}

function cleanRows(rows: PaymentReportDraft[], source: "manual" | "csv") {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
    return { ok: false as const, message: "Save between 1 and 100 transactions at a time." };
  }

  const cleaned: Array<{
    provider_reference: string | null;
    amount: number;
    currency: string;
    transaction_at: string;
    payer_label: string | null;
    note: string | null;
  }> = [];

  for (const row of rows) {
    if (!row || typeof row !== "object") {
      return { ok: false as const, message: "One transaction row is malformed. Nothing was saved." };
    }
    const providerReference = typeof row.providerReference === "string"
      ? row.providerReference.trim().slice(0, 120)
      : "";
    const amount = Number(row.amount);
    const currency = typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    const transactionDate = typeof row.transactionAt === "string" ? new Date(row.transactionAt) : null;

    if ((source === "csv" && !providerReference) ||
        !Number.isFinite(amount) || amount <= 0 || amount > 999_999_999_999.99 ||
        !/^[A-Z]{3}$/.test(currency) ||
        !transactionDate || Number.isNaN(transactionDate.getTime())) {
      return { ok: false as const, message: "One transaction has an invalid reference, amount, currency or date. Nothing was saved." };
    }

    cleaned.push({
      provider_reference: providerReference || null,
      amount: Math.round(amount * 100) / 100,
      currency,
      transaction_at: transactionDate.toISOString(),
      payer_label: typeof row.payerLabel === "string" ? row.payerLabel.trim().slice(0, 120) || null : null,
      note: typeof row.note === "string" ? row.note.trim().slice(0, 280) || null : null,
    });
  }

  return { ok: true as const, rows: cleaned };
}

async function saveReportedPayments(input: {
  organizationId: string;
  provider: string;
  rows: PaymentReportDraft[];
  source: "manual" | "csv";
}): Promise<ActionResult> {
  const auth = await requireSignedIn();
  if (!auth.ok) return auth;
  if (!isProvider(input.provider)) {
    return { ok: false, message: "Choose a supported payment channel." };
  }
  if (!(await verifyWorkspaceWriteAccess(auth.supabase, input.organizationId, auth.userId))) {
    return { ok: false, message: "Your workspace role does not allow payment reconciliation." };
  }

  const cleaned = cleanRows(input.rows, input.source);
  if (!cleaned.ok) return cleaned;

  try {
    const admin = createPaymentAdminClient();
    const references = Array.from(new Set(
      cleaned.rows.map((row) => row.provider_reference).filter((value): value is string => Boolean(value)),
    ));
    const existing = references.length
      ? await admin.from("payment_reports")
          .select("provider_reference")
          .eq("organization_id", input.organizationId)
          .eq("provider", input.provider)
          .in("provider_reference", references)
      : { data: [], error: null };

    if (existing.error) throw existing.error;
    const known = new Set((existing.data ?? []).map((row) => (row.provider_reference ?? "").trim().toLowerCase()));
    const seen = new Set<string>();
    let duplicates = 0;
    const rowsToInsert = cleaned.rows.filter((row) => {
      if (!row.provider_reference) return true;
      const key = row.provider_reference.trim().toLowerCase();
      if (known.has(key) || seen.has(key)) {
        duplicates += 1;
        return false;
      }
      seen.add(key);
      return true;
    });

    if (!rowsToInsert.length) {
      return { ok: true, inserted: 0, duplicates, message: "No new transactions saved. " + duplicates + " duplicate reference(s) were skipped." };
    }

    const { error } = await admin.from("payment_reports").insert(
      rowsToInsert.map((row) => ({
        organization_id: input.organizationId,
        provider: input.provider,
        ...row,
        source: input.source,
        match_status: "reported",
        reported_by: auth.userId,
      })),
    );
    if (error) {
      if (error.code === "23505") {
        return { ok: false, message: "A duplicate transaction reference was saved at the same time. Reload the page and import the statement again; no order was changed." };
      }
      throw error;
    }

    const { error: auditError } = await admin.from("audit_events").insert({
      organization_id: input.organizationId,
      actor_id: auth.userId,
      event_type: "payment.reported",
      resource_type: "payment_report",
      details: {
        provider: input.provider,
        source: input.source,
        inserted: rowsToInsert.length,
        duplicates_skipped: duplicates,
      },
    });
    if (auditError) console.error("[XiAV reconciliation audit skipped]", auditError.code ?? "unknown");

    return {
      ok: true,
      inserted: rowsToInsert.length,
      duplicates,
      message: rowsToInsert.length + " reported transaction(s) saved. " +
        duplicates + " duplicate reference(s) skipped. None were marked verified or paid.",
    };
  } catch {
    return { ok: false, message: "XiAV could not save the statement rows. Check that the reconciliation database update is installed, then try again." };
  }
}

export async function addReportedPayment(input: {
  organizationId: string;
  provider: ReconciliationProvider;
  row: PaymentReportDraft;
}): Promise<ActionResult> {
  return saveReportedPayments({
    organizationId: input.organizationId,
    provider: input.provider,
    rows: [input.row],
    source: "manual",
  });
}

export async function importReportedPayments(input: {
  organizationId: string;
  provider: ReconciliationProvider;
  rows: PaymentReportDraft[];
}): Promise<ActionResult> {
  return saveReportedPayments({
    organizationId: input.organizationId,
    provider: input.provider,
    rows: input.rows,
    source: "csv",
  });
}

export async function linkReportedPaymentToOrder(input: {
  reportId: string;
  orderId: string;
}): Promise<ActionResult> {
  const auth = await requireSignedIn();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(input.reportId) || !UUID_PATTERN.test(input.orderId)) {
    return { ok: false, message: "Choose a valid reported payment and order." };
  }

  try {
    const admin = createPaymentAdminClient();
    const { data: report, error: reportError } = await admin.from("payment_reports")
      .select("id,organization_id,provider,amount,currency,match_status,matched_order_id")
      .eq("id", input.reportId)
      .maybeSingle();
    if (reportError || !report) return { ok: false, message: "That reported payment could not be found." };

    if (!(await verifyWorkspaceWriteAccess(auth.supabase, report.organization_id, auth.userId))) {
      return { ok: false, message: "Your workspace role does not allow payment reconciliation." };
    }
    if (report.match_status !== "reported" || report.matched_order_id) {
      return { ok: false, message: "This reported payment is already linked. Reload the page to see its current status." };
    }

    const { data: order, error: orderError } = await admin.from("orders")
      .select("id,organization_id,order_number,status,payment_status,total_amount,currency")
      .eq("id", input.orderId)
      .eq("organization_id", report.organization_id)
      .maybeSingle();
    if (orderError || !order) return { ok: false, message: "That order is not in this business workspace." };

    const sameAmount = Math.round(Number(report.amount) * 100) === Math.round(Number(order.total_amount) * 100);
    const sameCurrency = String(report.currency).trim().toUpperCase() === String(order.currency).trim().toUpperCase();
    if (!sameAmount || !sameCurrency) {
      return { ok: false, message: "The transaction and order totals or currencies do not match. XiAV will not link them." };
    }
    if (!["confirmed", "processing"].includes(order.status) || order.payment_status !== "unpaid") {
      return { ok: false, message: "Only confirmed, unpaid orders can be linked. This does not change the order's payment status." };
    }

    const { data: linked, error: updateError } = await admin.from("payment_reports")
      .update({
        match_status: "matched",
        matched_order_id: order.id,
        matched_by: auth.userId,
        matched_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", report.id)
      .eq("match_status", "reported")
      .is("matched_order_id", null)
      .select("id")
      .maybeSingle();

    if (updateError?.code === "23505") {
      return { ok: false, message: "Another reported payment is already linked to this order." };
    }
    if (updateError || !linked) {
      return { ok: false, message: "This payment could not be linked. Reload the page and check its latest status." };
    }

    const { error: auditError } = await admin.from("audit_events").insert({
      organization_id: report.organization_id,
      actor_id: auth.userId,
      event_type: "payment.report_linked",
      resource_type: "payment_report",
      resource_id: report.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        provider: report.provider,
        amount: Number(report.amount),
        currency: report.currency,
        payment_status_unchanged: true,
      },
    });
    if (auditError) console.error("[XiAV reconciliation audit skipped]", auditError.code ?? "unknown");

    return {
      ok: true,
      message: "Reported payment linked to " + order.order_number + ". It is still not provider-verified, and the order remains unpaid until authoritative payment confirmation.",
    };
  } catch {
    return { ok: false, message: "XiAV could not link this reported payment. No order payment status was changed." };
  }
}
