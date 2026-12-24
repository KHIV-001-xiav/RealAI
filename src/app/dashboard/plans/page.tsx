import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { PLAN_CATALOG } from "@/lib/plans/catalog";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", claims.sub).maybeSingle();
  const displayName = profile?.display_name || (email.includes("@") ? email.split("@")[0] : email);

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="plans">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">XIAV PLANS</p>
            <h1>Plans</h1>
            <p className="muted">Start free. Paid plans will be added after prices and payment methods are decided. No payment is taken in the app today.</p>
          </div>
        </div>
        <div className="plans-grid">
          {Object.values(PLAN_CATALOG).map((plan) => (
            <article className="plan-card" key={plan.id}>
              <p className="eyebrow">{plan.name.toUpperCase()}</p>
              <h2>{plan.name}</h2>
              <strong className="plan-price">{plan.priceLabel}</strong>
              <p>{plan.summary}</p>
              <ul>
                {plan.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}
              </ul>
              <p className="muted">
                Up to {plan.limits.products} products, {plan.limits.customers} customers and {plan.limits.businesses} business
                {plan.limits.businesses === 1 ? "" : "es"}.
              </p>
            </article>
          ))}
        </div>
        <p className="module-helper">
          The founder still needs to choose prices and a payment method such as MTN Mobile Money, Airtel Money, Flutterwave or Pesapal.
        </p>
      </section>
    </DashboardShell>
  );
}
