"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { friendlyError, logTechnicalError } from "@/lib/copy/friendly-error";
import {
  CASH_BOOK_EXPENSE_CATEGORIES,
  CASH_BOOK_SALE_CATEGORIES,
  type CashBookKind,
} from "@/lib/cash-book/totals";
import { resolveCurrency } from "@/lib/money/currency";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CashBookActionResult = { ok: boolean; message: string };

export async function recordCashBookEntry(input: {
  organizationId: string;
  kind: CashBookKind;
  amount: number;
  description: string;
  category?: string;
}): Promise<CashBookActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected yet. Please try again later." };
  }

  const organizationId = input.organizationId.trim();
  const description = input.description.trim();
  const amount = Number(input.amount);
  const kind = input.kind;
  const category = (input.category ?? "").trim();
  const allowedCategories = kind === "sale" ? CASH_BOOK_SALE_CATEGORIES : CASH_BOOK_EXPENSE_CATEGORIES;

  if (!UUID_PATTERN.test(organizationId)) {
    return { ok: false, message: "Choose your business first." };
  }
  if (kind !== "sale" && kind !== "expense") {
    return { ok: false, message: "Choose sale or expense." };
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    return { ok: false, message: "Enter the amount of money." };
  }
  if (description.length < 1 || description.length > 180) {
    return { ok: false, message: "Write a short note about what this money was for." };
  }
  if (category && !(allowedCategories as readonly string[]).includes(category)) {
    return { ok: false, message: "Choose a category from the list, or leave it empty." };
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return { ok: false, message: "Please sign in again." };
  }

  const [{ data: membership }, { data: organization }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("organizations")
      .select("id, default_currency, is_archived")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);

  if (!membership || organization?.is_archived !== false) {
    return { ok: false, message: "You cannot save money records for that business." };
  }
  if (!["owner", "admin", "manager", "staff"].includes(membership.role)) {
    return { ok: false, message: "This account can look, but cannot save money records." };
  }

  const { error } = await supabase.from("cash_book_entries").insert({
    organization_id: organizationId,
    kind,
    amount,
    currency: resolveCurrency(organization.default_currency),
    description,
    category: category || null,
    recorded_by: userId,
  });

  if (error) {
    logTechnicalError("cash book save", error);
    return { ok: false, message: friendlyError(error.message, "XiAV could not save that money record. Please try again.") };
  }

  return {
    ok: true,
    message: kind === "sale" ? "Sale saved." : "Expense saved.",
  };
}
