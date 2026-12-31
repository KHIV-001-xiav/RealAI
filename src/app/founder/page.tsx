import Link from "next/link";
import { FounderShell } from "@/components/founder-shell";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

export const dynamic = "force-dynamic";

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function compactDate(key: string) {
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(key + "T12:00:00Z"));
}

export default async function FounderOverviewPage() {
  const founder = await requireFounder();

  let metricsUnavailable = false;
  let accounts = 0;
  let businesses = 0;
  let activeBusinesses = 0;
  let products = 0;
  let orders = 0;
  let feedbackTotal = 0;
  let newFeedback = 0;
  let ideas = 0;
  let bugs = 0;
  let signupRows: Array<{ created_at: string }> = [];
  let recentFeedback: Array<{ id: string; category: string; message: string; status: string; created_at: string }> = [];

  try {
    const admin = createPlatformAdminClient();
    const since = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString();

    const [
      accountResult,
      businessResult,
      activeBusinessResult,
      productResult,
      orderResult,
      feedbackCountResult,
      newFeedbackResult,
      ideaResult,
      bugResult,
      signupResult,
      feedbackRowsResult,
    ] = await Promise.all([
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("organizations").select("id", { count: "exact", head: true }),
      admin.from("organizations").select("id", { count: "exact", head: true }).eq("is_archived", false),
      admin.from("products").select("id", { count: "exact", head: true }).eq("is_active", true),
      admin.from("orders").select("id", { count: "exact", head: true }),
      admin.from("site_feedback").select("id", { count: "exact", head: true }),
      admin.from("site_feedback").select("id", { count: "exact", head: true }).eq("status", "new"),
      admin.from("site_feedback").select("id", { count: "exact", head: true }).eq("category", "idea"),
      admin.from("site_feedback").select("id", { count: "exact", head: true }).eq("category", "bug"),
      admin.from("profiles").select("created_at").gte("created_at", since).order("created_at", { ascending: true }).limit(5000),
      admin.from("site_feedback").select("id,category,message,status,created_at").order("created_at", { ascending: false }).limit(5),
    ]);

    if (
      accountResult.error || businessResult.error || activeBusinessResult.error ||
      productResult.error || orderResult.error || feedbackCountResult.error ||
      newFeedbackResult.error || ideaResult.error || bugResult.error ||
      signupResult.error || feedbackRowsResult.error
    ) {
      metricsUnavailable = true;
    } else {
      accounts = accountResult.count ?? 0;
      businesses = businessResult.count ?? 0;
      activeBusinesses = activeBusinessResult.count ?? 0;
      products = productResult.count ?? 0;
      orders = orderResult.count ?? 0;
      feedbackTotal = feedbackCountResult.count ?? 0;
      newFeedback = newFeedbackResult.count ?? 0;
      ideas = ideaResult.count ?? 0;
      bugs = bugResult.count ?? 0;
      signupRows = (signupResult.data ?? []) as Array<{ created_at: string }>;
      recentFeedback = (feedbackRowsResult.data ?? []) as typeof recentFeedback;
    }
  } catch {
    metricsUnavailable = true;
  }

  const today = new Date();
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 13 + index));
    const key = dayKey(date);
    return { key, label: compactDate(key), count: signupRows.filter((row) => dayKey(new Date(row.created_at)) === key).length };
  });
  const maxSignups = Math.max(1, ...days.map((day) => day.count));

  return (
    <FounderShell email={founder.email} active="overview">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">INTELLIGENCE FOR THE PLATFORM OWNER</p>
          <h1>Build XiAV with evidence.</h1>
          <p>Understand adoption, business activity and the problems visitors are reporting.</p>
        </div>
        <span className="founder-date">{new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(today)}</span>
      </div>

      {metricsUnavailable ? (
        <div className="founder-warning" role="status">
          Founder metrics could not be read. Check the server-side database read permissions and production Supabase connectivity.
        </div>
      ) : null}

      <section className="founder-metric-grid" aria-label="Platform metrics">
        <article className="founder-metric-card">
          <span>Registered accounts</span><strong>{accounts.toLocaleString()}</strong><small>Profiles created on XiAV</small>
        </article>
        <article className="founder-metric-card">
          <span>Businesses created</span><strong>{businesses.toLocaleString()}</strong><small>{activeBusinesses.toLocaleString()} currently active</small>
        </article>
        <article className="founder-metric-card">
          <span>Active products</span><strong>{products.toLocaleString()}</strong><small>Across business workspaces</small>
        </article>
        <article className="founder-metric-card">
          <span>Orders recorded</span><strong>{orders.toLocaleString()}</strong><small>Platform-wide order volume</small>
        </article>
      </section>

      <section className="founder-insight-grid">
        <article className="founder-panel founder-signup-panel">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">ACQUISITION</span><h2>New account activity</h2></div>
            <span className="founder-panel-total">{signupRows.length} <small>last 14 days</small></span>
          </div>
          <div className="founder-chart" role="img" aria-label="New account profiles created per day during the last 14 days">
            {days.map((day) => (
              <div className="founder-chart-column" key={day.key} title={day.label + ": " + day.count + " new accounts"}>
                <strong>{day.count || ""}</strong>
                <span className="founder-chart-track"><i style={{ height: (day.count / maxSignups * 100) + "%" }} /></span>
                <small>{day.label}</small>
              </div>
            ))}
          </div>
          <p className="founder-panel-note">Counts are based on account profiles, not anonymous website visits.</p>
        </article>

        <article className="founder-panel founder-feedback-summary">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">VOICE OF THE CUSTOMER</span><h2>What visitors are telling us</h2></div>
            <Link href="/founder/feedback">Open inbox →</Link>
          </div>
          <div className="founder-feedback-stats">
            <div><strong>{feedbackTotal}</strong><span>Total submissions</span></div>
            <div><strong>{newFeedback}</strong><span>New to review</span></div>
            <div><strong>{ideas}</strong><span>Ideas</span></div>
            <div><strong>{bugs}</strong><span>Reported problems</span></div>
          </div>
          {recentFeedback.length ? (
            <div className="founder-recent-feedback">
              {recentFeedback.slice(0, 3).map((item) => (
                <div key={item.id}>
                  <span>{item.category}</span>
                  <p>{item.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="founder-panel-note">No visitor feedback has been submitted yet. New submissions will appear in the inbox.</p>
          )}
        </article>
      </section>

      <section className="founder-panel founder-next-panel">
        <div>
          <span className="founder-eyebrow">PRODUCT IMPROVEMENT LOOP</span>
          <h2>Turn evidence into better product decisions.</h2>
          <p>Start with recurring bugs, repeated requests and where people stop using XiAV. The dashboard currently reports account profiles and recorded business activity; anonymous visitor traffic analytics are a separate measurement layer.</p>
        </div>
        <div className="founder-overview-actions">
          <Link className="founder-primary-link" href="/founder/accounts">Manage customer accounts</Link>
          <Link className="founder-primary-link" href="/founder/feedback">Review visitor feedback</Link>
        </div>
      </section>
    </FounderShell>
  );
}
