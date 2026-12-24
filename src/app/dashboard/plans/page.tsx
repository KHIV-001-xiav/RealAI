import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { PLAN_CATALOG } from "@/lib/plans/catalog";
import { LanguageSettings } from "@/components/language-picker";
import { getRequestMessages } from "@/lib/i18n/server";
import Link from "next/link";
import { preferredPersonName } from "@/lib/profile/prefs";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", claims.sub).maybeSingle();
  const displayName = preferredPersonName(profile?.display_name, email);
  const { messages } = await getRequestMessages();
  const planCopy = {
    free: {
      name: messages.plans.free,
      summary: messages.plans.freeSummary,
      benefits: [messages.plans.free1, messages.plans.free2, messages.plans.free3, messages.plans.free4],
    },
    pro: {
      name: messages.plans.pro,
      summary: messages.plans.proSummary,
      benefits: [messages.plans.pro1, messages.plans.pro2, messages.plans.pro3, messages.plans.pro4],
    },
  } as const;

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="plans">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">{messages.plans.eyebrow}</p>
            <h1>{messages.plans.title}</h1>
            <p className="muted">{messages.plans.help}</p>
          </div>
        </div>
        <LanguageSettings />
        <p><Link href="/dashboard/settings">{messages.settings.open}</Link></p>
        <div className="plans-grid">
          {Object.values(PLAN_CATALOG).map((plan) => {
            const copy = planCopy[plan.id];
            return (
            <article className="plan-card" key={plan.id}>
              <p className="eyebrow">{copy.name.toUpperCase()}</p>
              <h2>{copy.name}</h2>
              <strong className="plan-price">{messages.plans.coming}</strong>
              <p>{copy.summary}</p>
              <ul>
                {copy.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}
              </ul>
              <p className="muted">
                {(plan.limits.businesses === 1 ? messages.plans.limits : messages.plans.limitsMany)
                  .replace("{products}", String(plan.limits.products))
                  .replace("{customers}", String(plan.limits.customers))
                  .replace("{businesses}", String(plan.limits.businesses))}
              </p>
            </article>
            );
          })}
        </div>
        <p className="module-helper">{messages.plans.founder}</p>
      </section>
    </DashboardShell>
  );
}
