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
import { getRequestMessages } from "@/lib/i18n/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CashBookActionResult = { ok: boolean; message: string };

export async function recordCashBookEntry(input: {
  organizationId: string;
  kind: CashBookKind;
  amount: number;
  description: string;
  category?: string;
}): Promise<CashBookActionResult> {
  const { messages } = await getRequestMessages();
  if (!isSupabaseConfigured()) {
    return { ok: false, message: messages.cash.notConnected };
  }

  const organizationId = input.organizationId.trim();
  const description = input.description.trim();
  const amount = Number(input.amount);
  const kind = input.kind;
  const category = (input.category ?? "").trim();
  const allowedCategories = kind === "sale" ? CASH_BOOK_SALE_CATEGORIES : CASH_BOOK_EXPENSE_CATEGORIES;

  if (!UUID_PATTERN.test(organizationId)) {
    return { ok: false, message: messages.cash.chooseFirst };
  }
  if (kind !== "sale" && kind !== "expense") {
    return { ok: false, message: messages.cash.chooseKind };
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    return { ok: false, message: messages.cash.enterAmount };
  }
  if (description.length < 1 || description.length > 180) {
    return { ok: false, message: messages.cash.writeNote };
  }
  if (category && !(allowedCategories as readonly string[]).includes(category)) {
    return { ok: false, message: messages.cash.chooseCategory };
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return { ok: false, message: messages.cash.signInAgain };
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
    return { ok: false, message: messages.cash.cannotSave };
  }
  if (!["owner", "admin", "manager", "staff"].includes(membership.role)) {
    return { ok: false, message: messages.cash.lookOnly };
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
    return { ok: false, message: friendlyError(error.message, messages.cash.saveFailed) };
  }

  return {
    ok: true,
    message: kind === "sale" ? messages.cash.saleSaved : messages.cash.expenseSaved,
  };
}
