import { FounderShell } from "@/components/founder-shell";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { formatUGX, PLAN_CATALOG, type PlanId } from "@/lib/plans/catalog";
import {
  activateProTrialAction,
  issueSubscriptionInvoiceAction,
  verifySubscriptionPaymentAction,
} from "@/app/founder/subscriptions/actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ result?: string }>;

const resultMessages: Record<string,string> = {
  "invoice-issued": "Invoice created. Send the invoice details and payment instructions to the business owner.",
  "invoice-exists": "An active invoice already exists for that request.",
  "invoice-create-failed": "The invoice could not be created. Check the database and try again.",
  "trial-activated": "The 30-day Pro trial is active.",
  "trial-activation-failed": "The Pro trial could not be activated. Check whether this business has already used its trial.",
  "subscription-activated": "Payment was marked as manually verified and the subscription is active.",
  "payment-verification-failed": "The payment could not be verified or the invoice is no longer payable.",
  "payment-verification-input-invalid": "Complete the payment method, reference and manual confirmation.",
  "invalid-request": "The request identifier is invalid.",
  "request-not-invoiceable": "This request cannot be invoiced in its current state.",
  "plan-not-found": "The requested plan is missing from the plan catalogue.",
  "invalid-invoice-amount": "Enter a valid positive invoice amount.",
  "price-mismatch": "The amount does not match the approved catalogue price.",
};

function dateLabel(value: string | null): string {
  if (!value) return "Not set";
  return new Date(value).toLocaleString("en-UG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Kampala"});
}
function planName(value: string): string {
  return PLAN_CATALOG[value as PlanId]?.name ?? value;
}
function amount(value: number): string {
  return formatUGX(Number(value) || 0);
}

export default async function FounderSubscriptionsPage({searchParams}:{searchParams:SearchParams}) {
  const founder = await requireFounder();
  const params = await searchParams;
  const admin = createPlatformAdminClient();

  const [requestsResult,invoicesResult] = await Promise.all([
    admin.from("organization_subscription_requests")
      .select("id,organization_id,requested_by,plan_id,request_type,billing_cycle,status,created_at,reviewed_at")
      .order("created_at",{ascending:false}).limit(100),
    admin.from("subscription_invoices")
      .select("id,organization_id,subscription_request_id,invoice_number,plan_id,billing_cycle,amount_ugx,status,due_at,payment_provider,payment_reference,issued_at,payment_verified_at")
      .order("created_at",{ascending:false}).limit(100),
  ]);

  const requests = requestsResult.data ?? [];
  const invoices = invoicesResult.data ?? [];
  const organizationIds = [...new Set([
    ...requests.map((item)=>item.organization_id),
    ...invoices.map((item)=>item.organization_id),
  ])];
  const {data: organizations} = organizationIds.length
    ? await admin.from("organizations").select("id,name,slug").in("id",organizationIds)
    : {data:[]};
  const organizationNames = new Map((organizations ?? []).map((item)=>[item.id,item.name]));
  const invoiceByRequest = new Map(invoices.filter((item)=>item.subscription_request_id).map((item)=>[item.subscription_request_id!,item]));

  return (
    <FounderShell email={founder.email} active="subscriptions">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">REVENUE OPERATIONS</p>
          <h1>Subscriptions and invoices.</h1>
          <p>Review upgrade requests, issue UGX invoices, activate Pro trials and verify subscription payments.</p>
        </div>
      </div>

      {params.result && resultMessages[params.result] ? (
        <div className="founder-warning" role="status">{resultMessages[params.result]}</div>
      ) : null}

      <div className="founder-warning">
        Manual verification only: check your actual bank, Mobile Money or payment-provider settlement record before marking an invoice paid. This console does not claim a live automatic payment-provider confirmation.
      </div>

      <section className="founder-panel founder-subscription-panel">
        <div className="founder-panel-heading">
          <div><span className="founder-eyebrow">CUSTOMER REQUESTS</span><h2>Plan and trial requests</h2></div>
          <span className="founder-panel-total">{requests.length} <small>recent requests</small></span>
        </div>
        {requests.length ? (
          <div className="founder-subscription-list">
            {requests.map((request)=>{
              const invoice = invoiceByRequest.get(request.id);
              const businessName = organizationNames.get(request.organization_id) ?? "Business workspace";
              return (
                <article className="founder-subscription-row" key={request.id}>
                  <div className="founder-subscription-row-heading">
                    <div>
                      <strong>{businessName}</strong>
                      <p>{planName(request.plan_id)} · {request.request_type === "trial" ? "30-day trial request" : request.billing_cycle ?? "Custom proposal"} · {request.status.replace("_"," ")}</p>
                    </div>
                    <span className="founder-date">{dateLabel(request.created_at)}</span>
                  </div>
                  {invoice ? (
                    <p className="founder-panel-note">Invoice {invoice.invoice_number} · {amount(invoice.amount_ugx)} · {invoice.status}</p>
                  ) : null}
                  {request.request_type === "trial" && ["pending","in_review"].includes(request.status) && !invoice ? (
                    <form action={activateProTrialAction} className="founder-subscription-form">
                      <input type="hidden" name="requestId" value={request.id}/>
                      <button className="founder-action-button" type="submit">Activate 30-day Pro trial</button>
                    </form>
                  ) : null}
                  {request.request_type === "subscription" && ["pending","in_review"].includes(request.status) && !invoice ? (
                    <form action={issueSubscriptionInvoiceAction} className="founder-subscription-form">
                      <input type="hidden" name="requestId" value={request.id}/>
                      {request.plan_id === "enterprise" ? (
                        <>
                          <label>Agreed billing cycle
                            <select name="billingCycle" defaultValue="monthly" required>
                              <option value="monthly">Monthly</option>
                              <option value="annual">Annual</option>
                            </select>
                          </label>
                          <label>Agreed invoice amount (UGX)
                            <input type="number" name="amountUGX" min="1" step="1" required placeholder="Enter approved quote"/>
                          </label>
                        </>
                      ) : null}
                      <button className="founder-action-button" type="submit">Issue invoice</button>
                    </form>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="founder-panel-note">No subscription requests have arrived yet.</p>
        )}
      </section>

      <section className="founder-panel founder-subscription-panel">
        <div className="founder-panel-heading">
          <div><span className="founder-eyebrow">PAYMENT CONTROL</span><h2>Invoices and activation</h2></div>
          <span className="founder-panel-total">{invoices.length} <small>recent invoices</small></span>
        </div>
        {invoices.length ? (
          <div className="founder-subscription-list">
            {invoices.map((invoice)=>{
              const businessName = organizationNames.get(invoice.organization_id) ?? "Business workspace";
              return (
                <article className="founder-subscription-row" key={invoice.id}>
                  <div className="founder-subscription-row-heading">
                    <div>
                      <strong>{invoice.invoice_number} · {businessName}</strong>
                      <p>{planName(invoice.plan_id)} · {invoice.billing_cycle} · {amount(invoice.amount_ugx)} · {invoice.status}</p>
                    </div>
                    <span className="founder-date">Due {dateLabel(invoice.due_at)}</span>
                  </div>
                  {invoice.payment_verified_at ? (
                    <p className="founder-panel-note">Verified {dateLabel(invoice.payment_verified_at)} · {invoice.payment_provider} · {invoice.payment_reference}</p>
                  ) : null}
                  {["issued","overdue"].includes(invoice.status) ? (
                    <form action={verifySubscriptionPaymentAction} className="founder-subscription-form">
                      <input type="hidden" name="invoiceId" value={invoice.id}/>
                      <label>Payment method
                        <select name="paymentProvider" defaultValue="mobile_money" required>
                          <option value="mobile_money">Mobile Money</option>
                          <option value="bank">Bank transfer</option>
                          <option value="pesapal">Pesapal</option>
                          <option value="flutterwave">Flutterwave</option>
                          <option value="cash">Cash</option>
                          <option value="other">Other</option>
                        </select>
                      </label>
                      <label>Payment reference
                        <input name="paymentReference" required minLength={2} maxLength={160} placeholder="Transaction or bank reference"/>
                      </label>
                      <label className="founder-confirm-label">
                        <input type="checkbox" name="confirmManualPayment" value="yes" required/>
                        I have independently confirmed that this payment was received.
                      </label>
                      <button className="founder-action-button" type="submit">Verify payment and activate plan</button>
                    </form>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="founder-panel-note">No subscription invoices have been issued.</p>
        )}
      </section>
    </FounderShell>
  );
}
