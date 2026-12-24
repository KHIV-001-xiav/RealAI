import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { FirstRunSetup } from "@/components/first-run-setup";
import { HomeScreen } from "@/components/home-screen";
import { loadHomeDashboardData } from "@/lib/dashboard/home-data";
import { getRequestMessages } from "@/lib/i18n/server";
import { loadSignedInPersonalisation } from "@/lib/profile/load";
import { preferredPersonName } from "@/lib/profile/prefs";

type DashboardProps = {
  searchParams: Promise<{ issue?: string; created?: string }>;
};

type Membership = {
  organization_id: string;
  role: string;
};

export default async function DashboardHomePage({ searchParams }: DashboardProps) {
  const params = await searchParams;

  if (!isSupabaseConfigured()) {
    const { messages } = await getRequestMessages();
    return (
      <main className="setup-page">
        <div className="setup-card">
          <Image src="/xiav-app-icon.webp" alt="" width={42} height={42} unoptimized />
          <p className="eyebrow">{messages.home.setupEyebrow}</p>
          <h1>{messages.home.notConnected}</h1>
          <p>{messages.home.notConnectedHelp}</p>
          <Link className="button button-primary" href="/">
            {messages.home.backToHome}
          </Link>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (claimsError || !claims?.sub) {
    redirect("/login");
  }

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";

  const [profileResult, membershipResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("organization_members")
      .select("organization_id, role")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((item) => item.organization_id);
  let organizations: Array<{ id: string }> = [];

  if (organizationIds.length > 0) {
    const { data } = await supabase
      .from("organizations")
      .select("id")
      .in("id", organizationIds)
      .eq("is_archived", false);
    organizations = data ?? [];
  }

  let hasProduct = false;
  if (organizations.length > 0) {
    const { count } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizations.map((organization) => organization.id))
      .eq("is_active", true);
    hasProduct = (count ?? 0) > 0;
  }

  const personal = await loadSignedInPersonalisation();
  const displayName = personal?.displayName || preferredPersonName(profileResult.data?.display_name, email);

  const data = await loadHomeDashboardData();
  const { messages } = await getRequestMessages();
  const showMakeYours = Boolean(
    personal &&
    !personal.profile.personalisationCardDismissed &&
    (!personal.profile.avatarUrl || !personal.profile.displayName || !personal.shop.businessType),
  );

  return (
    <DashboardShell
      email={email}
      displayName={displayName}
      activeSection="home"
      notificationCount={data.notificationCount}
    >
      {params.created === "1" && (
        <div className="inline-notice success-notice" role="status">
          {messages.home.businessSaved}
        </div>
      )}
      {params.issue === "workspace" && (
        <div className="inline-notice error-notice" role="alert">
          {messages.home.businessSaveFailed}
        </div>
      )}

      <FirstRunSetup
        hasBusiness={organizations.length > 0}
        hasProduct={hasProduct}
        workspaceId={organizations[0]?.id ?? ""}
      />

      <HomeScreen
        displayName={displayName}
        data={data}
        favouriteApps={personal?.profile.favouriteApps ?? []}
        businessType={personal?.shop.businessType ?? null}
        showMakeYours={showMakeYours}
      />

      {membershipResult.error && (
        <p className="muted small-note">
          {messages.home.loadBusinessFailed}
        </p>
      )}
    </DashboardShell>
  );
}
