import Link from "next/link";
import "./wholesale-trade-desk.css";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { WholesaleTradeDesk } from "@/components/wholesale-trade-desk";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Membership = {
  organization_id: string;
  role: string;
};

type Organization = {
  id: string;
  name: string;
  country_code: string;
  default_currency: string;
  is_archived: boolean;
};

export default async function WholesaleTradePage() {
  if (!isSupabaseConfigured()) redirect("/");

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || typeof claims?.sub !== "string") {
    redirect("/login?next=%2Fdashboard%2Fmarketplace%2Ftrade");
  }

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const membershipResult = await supabase
    .from("organization_members")
    .select("organization_id,role")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((item) => item.organization_id);
  let organizations: Organization[] = [];

  if (organizationIds.length) {
    const organizationResult = await supabase
      .from("organizations")
      .select("id,name,country_code,default_currency,is_archived")
      .in("id", organizationIds)
      .eq("is_archived", false);
    organizations = (organizationResult.data ?? []) as Organization[];
  }

  const workspaces = organizations.map((organization) => ({
    id: organization.id,
    name: organization.name,
    country_code: organization.country_code,
    default_currency: organization.default_currency,
    role: memberships.find((item) => item.organization_id === organization.id)?.role ?? "member",
  }));

  return (
    <DashboardShell email={email} displayName={email} activeSection="marketplace">
      <main className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">XIAV / MARKETPLACE / WHOLESALE</p>
            <h1>Wholesale Trade Desk</h1>
            <p className="muted">Connect buyer demand to verified suppliers, compare quotations and manage the trade through seller delivery and buyer receipt.</p>
          </div>
          <Link className="button button-secondary" href="/marketplace">View public marketplace</Link>
        </div>
        {membershipResult.error ? (
          <div className="inline-notice error-notice" role="alert">XiAV could not load your business memberships. Refresh and try again.</div>
        ) : (
          <WholesaleTradeDesk workspaces={workspaces} userId={userId} />
        )}
      </main>
    </DashboardShell>
  );
}
