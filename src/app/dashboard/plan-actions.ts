"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { BillingCycle, PlanId } from "@/lib/plans/catalog";

const PLAN_IDS = new Set<PlanId>(["start", "pro", "business", "enterprise"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function requestXiAVPlanAction(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) redirect("/dashboard/plans?request=unavailable");

  const organizationId = field(formData, "organizationId");
  const planId = field(formData, "planId") as PlanId;
  const requestType = field(formData, "requestType") || "subscription";
  const rawCycle = field(formData, "billingCycle");
  const billingCycle = rawCycle as BillingCycle;

  if (!UUID_PATTERN.test(organizationId) || !PLAN_IDS.has(planId)) {
    redirect("/dashboard/plans?request=invalid");
  }
  if (requestType !== "subscription" && requestType !== "trial") {
    redirect("/dashboard/plans?request=invalid");
  }
  if (requestType === "trial" && (planId !== "pro" || rawCycle !== "")) {
    redirect("/dashboard/plans?request=invalid");
  }
  if (
    requestType === "subscription" &&
    (planId === "enterprise"
      ? rawCycle !== ""
      : billingCycle !== "monthly" && billingCycle !== "annual")
  ) {
    redirect("/dashboard/plans?request=invalid");
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect("/login");

  const [{ data: membership }, { data: organization }] = await Promise.all([
    supabase.from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("organizations")
      .select("id")
      .eq("id", organizationId)
      .eq("is_archived", false)
      .maybeSingle(),
  ]);

  if (!membership || !["owner", "admin"].includes(membership.role) || !organization) {
    redirect("/dashboard/plans?request=not-authorised");
  }

  if (requestType === "trial") {
    const { data: existingSubscription } = await supabase
      .from("organization_subscriptions")
      .select("plan_id,status,trial_started_at")
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (existingSubscription?.trial_started_at) {
      redirect("/dashboard/plans?request=trial-used");
    }
    if (!existingSubscription || existingSubscription.plan_id !== "free" || existingSubscription.status !== "active") {
      redirect("/dashboard/plans?request=trial-not-eligible");
    }
    const { data: previousTrial } = await supabase
      .from("organization_subscription_requests")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("request_type", "trial")
      .in("status", ["approved","in_review"])
      .limit(1)
      .maybeSingle();
    if (previousTrial) redirect("/dashboard/plans?request=trial-used");
  }

  const { data: pendingRequest } = await supabase
    .from("organization_subscription_requests")
    .select("id")
    .eq("organization_id", organizationId)
    .in("status", ["pending", "in_review"])
    .limit(1)
    .maybeSingle();

  if (pendingRequest) redirect("/dashboard/plans?request=pending");

  const { error } = await supabase.from("organization_subscription_requests").insert({
    organization_id: organizationId,
    requested_by: userId,
    plan_id: planId,
    request_type: requestType,
    billing_cycle: requestType === "trial" || planId === "enterprise" ? null : billingCycle,
    status: "pending",
  });

  if (error) {
    const isDuplicate = error.code === "23505";
    redirect("/dashboard/plans?request=" + (isDuplicate ? "pending" : "failed"));
  }

  revalidatePath("/dashboard/plans");
  redirect("/dashboard/plans?request=submitted");
}
