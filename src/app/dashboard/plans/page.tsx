import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { LanguageSettings } from "@/components/language-picker";
import { preferredPersonName } from "@/lib/profile/prefs";
import { annualSavingUGX, formatUGX, PLAN_CATALOG, type PlanId } from "@/lib/plans/catalog";
import { requestXiAVPlanAction } from "@/app/dashboard/plan-actions";
import { startXiAVSubscriptionPaymentAction } from "@/app/dashboard/subscription-payment-actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ request?: string; payment?: string }>;

const requestMessages: Record<string, string> = {
  submitted: "Your request has been received. XiAV will review it and contact the business owner about the next step.",
  pending: "There is already an open request for this business. XiAV will update that request rather than create another.",
  failed: "The request could not be saved. Please refresh and try again.",
  invalid: "Check the selected business and plan, then try again.",
  "not-authorised": "Only the business owner or an admin can request a subscription.",
  unavailable: "Subscription requests are temporarily unavailable.",
  "trial-used": "This business has already used its Pro trial. Choose a paid plan or contact XiAV for help.",
  "trial-not-eligible": "The Pro trial is available to businesses currently on Free. It cannot be used to switch from an existing paid plan.",
};

const paymentMessages: Record<string, string> = {
  success: "Payment verified successfully. Your paid plan is now active.",
  "pending-verification": "Your payment is being checked. Paid access will activate only after provider verification.",
  review: "A payment was received, but XiAV must review its amount or currency before activating the plan.",
  failed: "The payment was not completed. No paid access was granted.",
  cancelled: "You cancelled the payment. No subscription changes were made.",
  "not-confirmed": "XiAV could not confirm this payment. No paid access was granted.",
  "not-configured": "Online checkout is not ready yet. XiAV is completing its Flutterwave merchant setup.",
  "invalid-invoice": "The selected invoice is invalid. Refresh the page and try again.",
  "invoice-unavailable": "This invoice is no longer available for payment.",
  "not-authorised": "Only this workspace's owner or an admin can pay its subscription invoice.",
  "email-required": "Add a valid email address to your XiAV account before paying online.",
  "checkout-unavailable": "The checkout could not be started. Refresh and try again.",
  "checkout-failed": "Flutterwave could not create the checkout. No paid access was granted; please try again.",
};

function planPrice(plan: (typeof PLAN_CATALOG)[PlanId], cycle: "monthly" | "annual") {
  if (plan.customQuote) return "Custom proposal";
  const amount = cycle === "annual" ? plan.priceAnnualUGX : plan.priceMonthlyUGX;
  return amount === 0 ? "Free" : amount === null ? "Custom pricing" : formatUGX(amount as number);
}

function limitLabel(value: number | null): string {
  return value === null ? "Agreed capacity" : new Intl.NumberFormat("en-UG").format(value);
}

export default async function PlansPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const { data: profile } = await supabase.from("profiles")
    .select("display_name").eq("id", claims.sub).maybeSingle();
  const displayName = preferredPersonName(profile?.display_name, email);
  const params = await searchParams;
  const checkoutConfigured = Boolean(
    process.env.XIAV_FLUTTERWAVE_SECRET_KEY?.trim() &&
    process.env.XIAV_FLUTTERWAVE_WEBHOOK_HASH?.trim()
  );

  const { data: memberships } = await supabase.from("organization_members")
    .select("organization_id,role")
    .eq("user_id", claims.sub)
    .order("created_at", { ascending: true });

  const organizationIds = (memberships ?? []).map((item) => item.organization_id);
  const [organizationsResult, subscriptionsResult, requestsResult, invoicesResult] = organizationIds.length
    ? await Promise.all([
        supabase.from("organizations").select("id,name,default_currency,is_archived")
          .in("id", organizationIds).eq("is_archived", false),
        supabase.from("organization_subscriptions")
          .select("organization_id,plan_id,status,billing_cycle,current_period_end,trial_started_at,trial_ends_at,grace_period_ends_at,cancel_at_period_end")
          .in("organization_id", organizationIds),
        supabase.from("organization_subscription_requests")
          .select("id,organization_id,plan_id,request_type,billing_cycle,status,created_at")
          .in("organization_id", organizationIds)
          .in("status", ["pending","in_review"])
          .order("created_at", { ascending: false }),
        supabase.from("subscription_invoices")
          .select("id,organization_id,invoice_number,plan_id,amount_ugx,status,due_at,issued_at")
          .in("organization_id", organizationIds)
          .order("issued_at", { ascending: false })
          .limit(20),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const organizations = organizationsResult.data ?? [];
  const subscriptions = subscriptionsResult.data ?? [];
  const requests = requestsResult.data ?? [];
  const invoices = invoicesResult.data ?? [];
  const manageableOrganizations = organizations.filter((organization) =>
    (memberships ?? []).some((member) =>
      member.organization_id === organization.id && ["owner","admin"].includes(member.role)
    )
  );
  const selectedOrganization = manageableOrganizations[0] ?? organizations[0] ?? null;
  const canManageSelectedOrganization = Boolean(selectedOrganization && manageableOrganizations.some(
    (organization) => organization.id === selectedOrganization.id
  ));
  const selectedSubscription = selectedOrganization && canManageSelectedOrganization
    ? subscriptions.find((item) => item.organization_id === selectedOrganization.id)
    : null;
  const storedPlanId = selectedSubscription?.plan_id as PlanId | undefined;
  const storedPlan = storedPlanId && Object.prototype.hasOwnProperty.call(PLAN_CATALOG, storedPlanId)
    ? PLAN_CATALOG[storedPlanId]
    : PLAN_CATALOG.free;
  const today = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const activePeriod = selectedSubscription?.status === "active"
    && Boolean(selectedSubscription.current_period_end)
    && (selectedSubscription.current_period_end ?? "") >= today;
  const activeTrial = selectedSubscription?.status === "trialing"
    && Boolean(selectedSubscription.trial_ends_at)
    && new Date(selectedSubscription.trial_ends_at ?? 0).getTime() > Date.now();
  const activeGrace = selectedSubscription?.status === "past_due"
    && Boolean(selectedSubscription.grace_period_ends_at)
    && new Date(selectedSubscription.grace_period_ends_at ?? 0).getTime() > Date.now();
  const hasPaidEntitlement = storedPlan.id === "free" || activePeriod || activeTrial || activeGrace;
  const currentPlan = hasPaidEntitlement ? storedPlan : PLAN_CATALOG.free;
  const activeRequest = selectedOrganization
    ? requests.find((item) => item.organization_id === selectedOrganization.id)
    : null;

  const statusLabel = activeTrial
    ? "30-day trial"
    : activeGrace
      ? "Payment grace period"
      : storedPlan.id !== "free" && !hasPaidEntitlement
        ? "Paid period ended · Free access"
        : selectedSubscription?.cancel_at_period_end
          ? "Active · ends at period end"
          : "Active";

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="plans">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">XIAV MEMBERSHIP</p>
            <h1>Choose how your business grows.</h1>
            <p className="muted">One simple subscription per business workspace. Clear UGX prices, meaningful limits and no surprise charges.</p>
          </div>
        </div>
        <LanguageSettings />

        {params.request && requestMessages[params.request] ? (
          <p className="module-helper" role="status">{requestMessages[params.request]}</p>
        ) : null}
        {params.payment && paymentMessages[params.payment] ? (
          <p className="module-helper" role="status">{paymentMessages[params.payment]}</p>
        ) : null}

        {selectedOrganization && canManageSelectedOrganization ? (
          <section className="plan-current" aria-label="Current subscription">
            <p className="eyebrow">YOUR BUSINESS</p>
            <h2>{selectedOrganization.name}</h2>
            <p><strong>{currentPlan.name}</strong> · {statusLabel}</p>
            {selectedSubscription?.current_period_end ? (
              <p className="muted">Current paid period ends {new Date(selectedSubscription.current_period_end + "T00:00:00").toLocaleDateString("en-UG",{day:"numeric",month:"long",year:"numeric"})}.</p>
            ) : null}
            {selectedSubscription?.trial_ends_at ? (
              <p className="muted">Trial ends {new Date(selectedSubscription.trial_ends_at).toLocaleDateString("en-UG",{day:"numeric",month:"long",year:"numeric"})}.</p>
            ) : null}
            {activeRequest ? (
              <p className="module-helper">Request in progress: {PLAN_CATALOG[activeRequest.plan_id as PlanId]?.name ?? activeRequest.plan_id} · {activeRequest.request_type === "trial" ? "30-day trial" : activeRequest.billing_cycle ?? "custom"} · {activeRequest.status.replace("_"," ")}.</p>
            ) : null}
            {invoices.filter((invoice) => invoice.organization_id === selectedOrganization.id).slice(0, 3).map((invoice) => (
              <div className="module-helper" key={invoice.id}>
                <p>Invoice {invoice.invoice_number} · {formatUGX(Number(invoice.amount_ugx))} · {invoice.status}</p>
                {invoice.status === "issued" || invoice.status === "overdue" ? (
                  checkoutConfigured ? (
                    <form action={startXiAVSubscriptionPaymentAction}>
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <button className="secondary-button" type="submit">Pay securely with Flutterwave</button>
                    </form>
                  ) : (
                    <p>Online checkout is being configured. XiAV will activate paid access only after payment verification.</p>
                  )
                ) : null}
              </div>
            ))}
          </section>
        ) : selectedOrganization ? (
          <p className="module-helper">Subscription details and billing requests are managed by this business’s owner or an administrator.</p>
        ) : (
          <p className="module-helper">Create a business workspace first. Subscriptions are attached to a business, not a personal user account.</p>
        )}

        <div className="plans-grid plans-grid-premium">
          {Object.values(PLAN_CATALOG).filter((plan) => plan.id !== "free").map((plan) => {
            const current = currentPlan.id === plan.id;
            const pending = activeRequest?.plan_id === plan.id;
            return (
              <article className={plan.featured ? "plan-card plan-card-featured" : "plan-card"} key={plan.id}>
                {plan.featured ? <p className="eyebrow">MOST POPULAR</p> : <p className="eyebrow">XIAV {plan.name.toUpperCase()}</p>}
                <h2>{plan.name}</h2>
                {plan.customQuote ? (
                  <strong className="plan-price">Custom pricing</strong>
                ) : (
                  <>
                    <strong className="plan-price">{planPrice(plan,"monthly")}</strong>
                    <p className="muted">or {planPrice(plan,"annual")} · save {formatUGX(annualSavingUGX(plan))} per year</p>
                  </>
                )}
                <p>{plan.summary}</p>
                <ul>{plan.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
                <p className="muted">
                  Capacity: {limitLabel(plan.limits.teamMembers)} team members · {limitLabel(plan.limits.products)} products · {limitLabel(plan.limits.customers)} customers.
                </p>
                <p className="muted">
                  Daily allowance: {limitLabel(plan.limits.aiQuestionsPerDay)} AI questions · {limitLabel(plan.limits.marketingDraftsPerDay)} marketing drafts.
                </p>
                {manageableOrganizations.length > 0 ? (
                  <form action={requestXiAVPlanAction} className="plan-request-form">
                    <label className="field-label" htmlFor={"workspace-" + plan.id}>Business workspace</label>
                    <select id={"workspace-" + plan.id} name="organizationId" defaultValue={selectedOrganization?.id} required>
                      {manageableOrganizations.map((organization) => (
                        <option key={organization.id} value={organization.id}>{organization.name}</option>
                      ))}
                    </select>
                    <input type="hidden" name="planId" value={plan.id} />
                    {plan.customQuote ? (
                      <input type="hidden" name="billingCycle" value="" />
                    ) : (
                      <label className="field-label">
                        Billing
                        <select name="billingCycle" defaultValue="monthly">
                          <option value="monthly">Monthly · {planPrice(plan,"monthly")}</option>
                          <option value="annual">Annual · {planPrice(plan,"annual")}</option>
                        </select>
                      </label>
                    )}
                    <input type="hidden" name="requestType" value="subscription" />
                    <button className="primary-button" type="submit" disabled={current || Boolean(pending) || Boolean(activeRequest)}>
                      {current ? "Current plan" : pending || activeRequest ? "Request pending" : plan.customQuote ? "Request a proposal" : "Request this plan"}
                    </button>
                  </form>
                ) : (
                  <p className="muted">Only a business owner or admin can request a plan.</p>
                )}
                {plan.id === "pro" && manageableOrganizations.length > 0 && currentPlan.id === "free" && !selectedSubscription?.trial_started_at ? (
                  <form action={requestXiAVPlanAction} className="plan-trial-form">
                    <input type="hidden" name="organizationId" value={selectedOrganization?.id} />
                    <input type="hidden" name="planId" value="pro" />
                    <input type="hidden" name="requestType" value="trial" />
                    <input type="hidden" name="billingCycle" value="" />
                    <button className="secondary-button" type="submit" disabled={Boolean(activeRequest)}>
                      Request a 30-day Pro trial
                    </button>
                    <p className="muted">No payment card required. Trial activation is reviewed by XiAV.</p>
                  </form>
                ) : null}
              </article>
            );
          })}
        </div>

        <section className="plan-billing-note">
          <h2>How subscription payments work</h2>
          <p>Choose a plan and submit a request. XiAV reviews it and issues a UGX invoice. The workspace owner or admin can then pay through XiAV’s Flutterwave checkout using the payment methods enabled for the XiAV merchant account.</p>
          <p>XiAV verifies the transaction directly with Flutterwave and checks the invoice reference, exact amount and UGX currency before activating paid access. A browser redirect or payment screenshot alone never activates a subscription. Business owners’ own payment gateway accounts remain separate from XiAV subscription collection.</p>
          <p>No automatic renewals or silent charges. Subscriptions are prepaid. When a paid period ends without renewal, business records remain available and the workspace returns to Free limits.</p>
          <p>When a paid period ends without renewal, business records remain available. The workspace returns to Free limits after any applicable grace period; XiAV does not delete business data because a subscription expires.</p>
        </section>
      </section>
    </DashboardShell>
  );
}
