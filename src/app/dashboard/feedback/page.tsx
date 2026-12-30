import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { FeedbackInbox, type FeedbackInboxItem } from "@/components/feedback-inbox";

export const dynamic = "force-dynamic";

export default async function FeedbackInboxPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = !claimsError && typeof claims?.sub === "string" ? claims.sub : null;
  if (!userId) redirect("/login");

  const email = typeof claims?.email === "string" ? claims.email : "XiAV founder";
  const { data: admin, error: adminError } = await supabase
    .from("xiav_platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (adminError || !admin) redirect("/dashboard");

  const { data, error } = await supabase
    .from("site_feedback")
    .select("id,category,rating,message,display_name,contact_email,page_path,locale,status,created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const items = (data ?? []) as FeedbackInboxItem[];

  return (
    <DashboardShell
      email={email}
      displayName={email}
      activeSection="feedback"
      isFeedbackAdmin
    >
      <section className="module-page feedback-inbox-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">LISTEN TO VISITORS</p>
            <h1>Feedback inbox</h1>
            <p className="muted">Ideas, questions and problems shared by people visiting XiAV.</p>
          </div>
          <span className="feedback-inbox-count">{items.length} {items.length === 1 ? "message" : "messages"}</span>
        </div>

        {error ? (
          <p className="feedback-inbox-error" role="alert">Feedback could not be loaded. Refresh and try again.</p>
        ) : (
          <FeedbackInbox initialItems={items} />
        )}
      </section>
    </DashboardShell>
  );
}
