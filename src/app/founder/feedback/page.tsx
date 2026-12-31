import { FounderShell } from "@/components/founder-shell";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createClient } from "@/lib/supabase/server";
import { FeedbackInbox, type FeedbackInboxItem } from "@/components/feedback-inbox";

export const dynamic = "force-dynamic";

export default async function FounderFeedbackPage() {
  const founder = await requireFounder();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_feedback")
    .select("id,category,rating,message,display_name,contact_email,page_path,locale,status,created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const items = (data ?? []) as FeedbackInboxItem[];

  return (
    <FounderShell email={founder.email} active="feedback">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">CUSTOMER DISCOVERY</p>
          <h1>Visitor feedback</h1>
          <p>Read suggestions, investigate problems and respond to visitors who left an email address.</p>
        </div>
        <span className="founder-date">{items.length} submissions</span>
      </div>
      {error ? (
        <div className="founder-warning" role="alert">Feedback could not be loaded. Refresh and try again.</div>
      ) : (
        <FeedbackInbox initialItems={items} />
      )}
    </FounderShell>
  );
}
