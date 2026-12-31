import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { submitMarketplaceVerification } from "@/app/dashboard/marketplace-actions";

export const dynamic = "force-dynamic";

type Membership = { organization_id: string; role: string };
type Organization = { id: string; name: string; country_code: string; business_type: string | null; is_archived: boolean };
type Profile = { organization_id: string; verification_status: string; is_published: boolean };
type Verification = {
  id: string;
  organization_id: string;
  legal_business_name: string;
  verification_type: string;
  status: string;
  review_note: string;
  submitted_at: string;
  reviewed_at: string | null;
};

const statusLabel: Record<string, string> = {
  unverified: "Not verified",
  pending_review: "Under review",
  verified: "Verified",
  rejected: "Needs another submission",
};

const errorMessages: Record<string, string> = {
  "not-configured": "XiAV is not connected to its business database.",
  "invalid-workspace": "Choose a valid business workspace.",
  "invalid-business-name": "Enter the registered or commonly used business name.",
  "invalid-business-type": "Describe the type of business.",
  "invalid-document-type": "Choose an accepted verification document.",
  "invalid-contact": "Enter a valid business contact phone number.",
  "invalid-document": "Upload a PDF, JPG, PNG or WEBP file 4 MB or smaller.",
  "workspace-access": "You do not have access to that business workspace.",
  role: "Only a business owner, admin or manager can submit verification.",
  "already-pending": "A verification request is already waiting for review.",
  "load-failed": "XiAV could not check your verification status. Refresh and try again.",
  "profile-setup": "XiAV could not prepare the business profile. No verification request was submitted.",
  "upload-failed": "The document could not be uploaded. Check your connection and try again.",
  "submit-failed": "The application could not be submitted. Your business records were not changed.",
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-UG", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export default async function MarketplaceSellerPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; submitted?: string }>;
}) {
  const params = await searchParams;
  if (!isSupabaseConfigured()) redirect("/");

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  const email = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "Signed-in account";
  if (claimsError || typeof userId !== "string") redirect("/login");

  const membershipResult = await supabase
    .from("organization_members")
    .select("organization_id,role")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((item) => item.organization_id);
  let organizations: Organization[] = [];
  let profiles: Profile[] = [];
  let verifications: Verification[] = [];
  let loadFailed = Boolean(membershipResult.error);

  if (organizationIds.length) {
    const managerOrganizationIds = memberships
      .filter((item) => ["owner", "admin", "manager"].includes(item.role))
      .map((item) => item.organization_id);
    const [organizationResult, profileResult] = await Promise.all([
      supabase.from("organizations")
        .select("id,name,country_code,business_type,is_archived")
        .in("id", organizationIds)
        .eq("is_archived", false),
      supabase.from("business_network_profiles")
        .select("organization_id,verification_status,is_published")
        .in("organization_id", organizationIds),
    ]);
    const verificationResult = managerOrganizationIds.length
      ? await supabase.from("marketplace_seller_verifications")
          .select("id,organization_id,legal_business_name,verification_type,status,review_note,submitted_at,reviewed_at")
          .in("organization_id", managerOrganizationIds)
          .order("submitted_at", { ascending: false })
      : { data: [], error: null };
    if (organizationResult.error || profileResult.error || verificationResult.error) loadFailed = true;
    organizations = (organizationResult.data ?? []) as Organization[];
    profiles = (profileResult.data ?? []) as Profile[];
    verifications = (verificationResult.data ?? []) as Verification[];
  }

  const workspaces = organizations.map((organization) => ({
    ...organization,
    role: memberships.find((item) => item.organization_id === organization.id)?.role ?? "member",
    profile: profiles.find((item) => item.organization_id === organization.id) ?? null,
    latest: verifications.find((item) => item.organization_id === organization.id) ?? null,
  }));

  return (
    <DashboardShell email={email} displayName={email} activeSection="marketplace">
      <main className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">XIAV / MARKETPLACE</p>
            <h1>Sell through XiAV Marketplace</h1>
            <p className="muted">Connect your existing business catalogue. Submit verification once; buyers will only discover approved, published sellers.</p>
          </div>
          <Link className="button button-secondary" href="/dashboard/marketplace/trade">Open wholesale Trade Desk</Link>
        </div>

        {params.submitted === "1" ? (
          <div className="inline-notice success-notice" role="status">Your verification request has been submitted for review.</div>
        ) : null}
        {params.error ? (
          <div className="inline-notice error-notice" role="alert">{errorMessages[params.error] ?? "XiAV could not complete the request. Please try again."}</div>
        ) : null}
        {loadFailed ? (
          <div className="inline-notice error-notice" role="alert">Some marketplace information could not be loaded. Refresh before submitting another request.</div>
        ) : null}

        {!workspaces.length ? (
          <section className="module-panel">
            <h2>Create a business workspace first</h2>
            <p className="muted">The marketplace connects to a real XiAV business workspace, its catalogue and stock records.</p>
            <Link className="button button-primary" href="/dashboard">Open XiAV home</Link>
          </section>
        ) : (
          <div className="marketplace-seller-workspaces">
            {workspaces.map((workspace) => {
              const status = workspace.profile?.verification_status ?? "unverified";
              const latest = workspace.latest;
              const isManager = ["owner", "admin", "manager"].includes(workspace.role);
              const pending = status === "pending_review" || latest?.status === "pending_review";
              const verified = status === "verified";
              return (
                <section className="module-panel marketplace-seller-panel" key={workspace.id}>
                  <div className="marketplace-seller-panel-heading">
                    <div>
                      <p className="eyebrow">BUSINESS WORKSPACE</p>
                      <h2>{workspace.name}</h2>
                      <p className="muted">{workspace.business_type || "Business"} · {workspace.country_code} · {workspace.role}</p>
                    </div>
                    <span className={verified ? "marketplace-status marketplace-status-verified" : pending ? "marketplace-status marketplace-status-pending" : "marketplace-status"}>
                      {statusLabel[status] ?? status}
                    </span>
                  </div>

                  {verified ? (
                    <div className="marketplace-seller-approved">
                      <h3>Your business is verified.</h3>
                      <p className="muted">You can now prepare your business for discovery. Publish your XiAV store and keep product prices and stock up to date. Only active supply listings connected to your catalogue can appear in wholesale discovery.</p>
                      <div className="marketplace-seller-actions">
                        <Link className="button button-primary" href="/dashboard/storefront">Manage my store</Link>
                        <Link className="button button-secondary" href="/marketplace">View marketplace</Link>
                      </div>
                      {workspace.profile?.is_published ? <p className="marketplace-verified-note">Your marketplace business profile is published.</p> : <p className="marketplace-muted">Your profile is verified but not yet published for supplier discovery.</p>}
                    </div>
                  ) : pending ? (
                    <div className="marketplace-seller-pending">
                      <h3>Verification is being reviewed</h3>
                      <p className="muted">Your document is stored privately. Buyers cannot discover this business as a verified marketplace seller until the review is approved.</p>
                      {latest ? <small>Submitted {formatDate(latest.submitted_at)} · {latest.verification_type.replaceAll("_", " ")}</small> : null}
                    </div>
                  ) : (
                    <div className="marketplace-verification-form-wrap">
                      {latest?.status === "rejected" && latest.review_note ? (
                        <div className="inline-notice error-notice">Review note: {latest.review_note}</div>
                      ) : null}
                      {!isManager ? (
                        <p className="muted">Ask a business owner, admin or manager to submit the verification request.</p>
                      ) : (
                        <>
                          <p className="muted">Submit one business document for review. Accepted documents: business registration, trading licence or a local business letter.</p>
                          <form action={submitMarketplaceVerification} className="marketplace-verification-form" encType="multipart/form-data">
                            <input type="hidden" name="organization_id" value={workspace.id} />
                            <label className="field">
                              Business name
                              <input name="legal_business_name" required minLength={2} maxLength={180} defaultValue={workspace.name} />
                            </label>
                            <label className="field">
                              Business type
                              <input name="business_type" required minLength={2} maxLength={80} defaultValue={workspace.business_type ?? ""} placeholder="Retail shop, wholesaler, distributor..." />
                            </label>
                            <div className="marketplace-form-grid">
                              <label className="field">
                                Verification document
                                <select name="verification_type" required defaultValue="business_registration">
                                  <option value="business_registration">Business registration</option>
                                  <option value="trading_license">Trading licence</option>
                                  <option value="local_business_letter">Local business letter</option>
                                </select>
                              </label>
                              <label className="field">
                                Document reference (optional)
                                <input name="reference_number" maxLength={80} placeholder="Registration or licence number" />
                              </label>
                            </div>
                            <label className="field">
                              Business contact phone
                              <input name="contact_phone" type="tel" inputMode="tel" required minLength={8} maxLength={24} placeholder="+256..." />
                            </label>
                            <label className="field">
                              Upload document
                              <input name="document" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" />
                              <span className="field-help">PDF, JPG, PNG or WEBP · Maximum 4 MB · Visible only to authorised XiAV reviewers.</span>
                            </label>
                            <button className="button button-primary" type="submit">Submit business verification</button>
                          </form>
                        </>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
        <section className="module-panel marketplace-trust-note">
          <h2>What verification means</h2>
          <p className="muted">XiAV reviews the submitted business evidence. Verification is not a guarantee of product quality, stock, payment or delivery. Reviews will be tied to completed transactions, not open listings.</p>
        </section>
      </main>
    </DashboardShell>
  );
}
