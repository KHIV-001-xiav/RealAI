import { FounderShell } from "@/components/founder-shell";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { reviewMarketplaceVerification } from "@/app/founder/marketplace-verification-actions";

export const dynamic = "force-dynamic";

type Verification = {
  id: string;
  organization_id: string;
  submitted_by: string;
  legal_business_name: string;
  business_type: string;
  verification_type: string;
  reference_number: string;
  contact_phone: string;
  document_path: string;
  status: string;
  submitted_at: string;
};
type Organization = { id: string; name: string; country_code: string; business_type: string | null };

export default async function FounderMarketplaceVerificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reviewed?: string }>;
}) {
  const founder = await requireFounder();
  const params = await searchParams;
  const admin = createPlatformAdminClient();
  const { data, error } = await admin
    .from("marketplace_seller_verifications")
    .select("id,organization_id,submitted_by,legal_business_name,business_type,verification_type,reference_number,contact_phone,document_path,status,submitted_at")
    .eq("status", "pending_review")
    .order("submitted_at", { ascending: true })
    .limit(100);
  const requests = (data ?? []) as Verification[];
  const organizationIds = [...new Set(requests.map((request) => request.organization_id))];
  let organizations: Organization[] = [];
  if (organizationIds.length) {
    const organizationResult = await admin
      .from("organizations")
      .select("id,name,country_code,business_type")
      .in("id", organizationIds);
    organizations = (organizationResult.data ?? []) as Organization[];
  }
  const organizationById = new Map(organizations.map((organization) => [organization.id, organization]));
  const rows = await Promise.all(requests.map(async (request) => {
    const signed = await admin.storage
      .from("marketplace-verification-documents")
      .createSignedUrl(request.document_path, 600);
    return { request, documentUrl: signed.data?.signedUrl ?? null };
  }));

  return (
    <FounderShell email={founder.email} active="marketplace">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">MARKETPLACE TRUST</p>
          <h1>Seller verification</h1>
          <p>Review business evidence before a supplier can publish and transact in XiAV Marketplace.</p>
        </div>
        <span className="founder-date">{requests.length} pending</span>
      </div>
      {params.reviewed === "1" ? <div className="founder-success">Verification decision saved.</div> : null}
      {params.error ? <div className="founder-warning">{params.error === "invalid" ? "The review details were invalid." : "The verification review could not be completed."}</div> : null}
      {error ? (
        <div className="founder-warning">Verification requests could not be loaded. Check the marketplace migration and server configuration.</div>
      ) : rows.length === 0 ? (
        <div className="founder-empty">
          <h2>No pending verification requests</h2>
          <p>New seller applications will appear here after a business owner or manager submits its documents.</p>
        </div>
      ) : (
        <div className="founder-verification-list">
          {rows.map(({ request, documentUrl }) => {
            const organization = organizationById.get(request.organization_id);
            return (
              <article className="founder-verification-card" key={request.id}>
                <div className="founder-verification-card-heading">
                  <div>
                    <span className="founder-eyebrow">BUSINESS APPLICATION</span>
                    <h2>{request.legal_business_name}</h2>
                    <p>{organization?.name ?? "Business workspace"} · {organization?.country_code ?? ""}</p>
                  </div>
                  <span className="founder-pending-pill">Pending review</span>
                </div>
                <dl className="founder-verification-details">
                  <div><dt>Business type</dt><dd>{request.business_type}</dd></div>
                  <div><dt>Evidence</dt><dd>{request.verification_type.replaceAll("_", " ")}</dd></div>
                  <div><dt>Reference</dt><dd>{request.reference_number || "Not supplied"}</dd></div>
                  <div><dt>Contact</dt><dd>{request.contact_phone}</dd></div>
                  <div><dt>Submitted</dt><dd>{new Date(request.submitted_at).toLocaleString("en-UG")}</dd></div>
                </dl>
                {documentUrl ? (
                  <a className="founder-document-link" href={documentUrl} target="_blank" rel="noreferrer">Open private verification document ↗</a>
                ) : (
                  <p className="founder-warning">The private document link could not be generated. Do not approve without reviewing the evidence.</p>
                )}
                <form action={reviewMarketplaceVerification} className="founder-verification-review">
                  <input type="hidden" name="verification_id" value={request.id} />
                  <label>
                    Review note (optional)
                    <textarea name="review_note" maxLength={500} rows={2} placeholder="Explain the decision or what needs correction." />
                  </label>
                  <div>
                    <button className="founder-approve-button" type="submit" name="status" value="approved" disabled={!documentUrl}>Approve and verify seller</button>
                    <button className="founder-reject-button" type="submit" name="status" value="rejected">Reject application</button>
                  </div>
                </form>
              </article>
            );
          })}
        </div>
      )}
    </FounderShell>
  );
}
