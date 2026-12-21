"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export type StorefrontRequestManagementResult = {
  ok: boolean;
  message: string;
  orderNumber?: string;
};

/**
 * The database RPC repeats authentication, workspace membership and role
 * checks, then atomically creates a draft order or declines the request.
 */
export async function manageStorefrontOrderRequest(
  requestId: string,
  action: "accept" | "decline",
): Promise<StorefrontRequestManagementResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database." };
  }
  if (typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
      !["accept", "decline"].includes(action)) {
    return { ok: false, message: "That customer request action is invalid." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims?.sub) {
    return { ok: false, message: "Your session has expired. Sign in again." };
  }

  const { data: request, error: requestError } = await supabase
    .from("storefront_order_requests")
    .select("organization_id")
    .eq("id", requestId)
    .maybeSingle();

  if (requestError || !request) {
    return { ok: false, message: "That customer request could not be found in your active workspaces." };
  }

  const { data: workspace, error: workspaceError } = await supabase
    .from("organizations")
    .select("is_archived")
    .eq("id", request.organization_id)
    .maybeSingle();

  if (workspaceError || !workspace) {
    return { ok: false, message: "The business workspace for this request could not be verified." };
  }
  if (workspace.is_archived) {
    return { ok: false, message: "This request belongs to an archived business workspace and cannot be processed." };
  }

  const { data, error } = await supabase.rpc("manage_storefront_order_request", {
    p_request_id: requestId,
    p_action: action,
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("permission")) {
      return { ok: false, message: "Your workspace role does not allow this action." };
    }
    if (message.includes("no longer available") || message.includes("not active")) {
      return { ok: false, message: "A requested product is no longer active. Review the request and contact the customer before creating an order." };
    }
    if (message.includes("already declined")) {
      return { ok: false, message: "This request has already been declined." };
    }
    return { ok: false, message: "XiAV could not complete that request. Refresh the page and try again." };
  }

  const result = data as { order_number?: string; request_number?: string } | null;
  if (action === "decline") {
    return { ok: true, message: "Request " + (result?.request_number ?? "") + " declined." };
  }

  return {
    ok: true,
    orderNumber: result?.order_number,
    message: result?.order_number
      ? "Request accepted. XiAV created draft order " + result.order_number + ". No payment or stock movement was recorded."
      : "Request accepted and converted into a draft order.",
  };
}
