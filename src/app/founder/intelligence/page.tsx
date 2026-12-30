import Link from "next/link";
import { FounderShell } from "@/components/founder-shell";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { resolveXiAVAIProvider } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

type PlatformEvent = {
  event_name: string;
  visitor_id: string | null;
  user_id: string | null;
  workspace_id: string | null;
  country_code: string | null;
  route: string;
  created_at: string;
};

type AIRequest = {
  user_id: string | null;
  provider: string;
  model: string;
  latency_ms: number;
  succeeded: boolean;
  failure_code: string | null;
  voice_mode: boolean;
  created_at: string;
};

type PlatformError = {
  fingerprint: string;
  source: string;
  route: string;
  error_name: string;
  error_code: string | null;
  status_code: number | null;
  created_at: string;
};

type UptimeSummary = {
  monitor: string;
  status: "up" | "down" | "unknown";
  latestCheck: {
    checkedAt: string;
    status: "up" | "down";
    responseMs: number;
    httpStatus: number | null;
    failureCode: string | null;
  } | null;
  uptime24hPct: number | null;
  uptime7dPct: number | null;
  checks24h: number;
  failures24h: number;
  averageResponseMs24h: number | null;
  history24h: Array<{
    hour: string;
    checks: number;
    success_percent: number;
    avg_response_ms: number | null;
  }>;
  limitations: string;
};

type Profile = { id: string; created_at: string };
type Organization = { country_code: string; is_archived: boolean; created_at: string };

function dayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().slice(0, 10);
}

function shortDay(key: string): string {
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(key + "T12:00:00Z"));
}

function percent(numerator: number, denominator: number): string {
  return denominator > 0 ? ((numerator / denominator) * 100).toFixed(1) + "%" : "—";
}

function countDaysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function formatLatency(value: number): string {
  return value > 0 ? Math.round(value).toLocaleString() + " ms" : "—";
}

export default async function FounderIntelligencePage() {
  const founder = await requireFounder();

  let uptimeSummary: UptimeSummary | null = null;
  try {
    const monitorResponse = await fetch(
      "https://xiav-platform-uptime.khivanug.workers.dev/summary",
      { cache: "no-store", signal: AbortSignal.timeout(2500) },
    );
    if (monitorResponse.ok) {
      const candidate: unknown = await monitorResponse.json();
      if (
        candidate &&
        typeof candidate === "object" &&
        (candidate as UptimeSummary).monitor === "xiav-platform-uptime"
      ) {
        uptimeSummary = candidate as UptimeSummary;
      }
    }
  } catch {
    // The founder dashboard remains available if the independent monitor cannot be reached.
  }

  let metricsUnavailable = false;
  let telemetryReady = false;
  let databaseHealthy = false;
  let aiProvider = "unknown";
  let aiConfigured = false;

  let totalAccounts = 0;
  let totalBusinesses = 0;
  let activeBusinesses = 0;
  let events: PlatformEvent[] = [];
  let aiRequests: AIRequest[] = [];
  let platformErrors: PlatformError[] = [];
  let profiles: Profile[] = [];
  let organizations: Organization[] = [];
  let bugFeedback30d = 0;
  let unresolvedBugFeedback = 0;

  try {
    const provider = resolveXiAVAIProvider();
    aiProvider = provider;
    aiConfigured = provider === "groq"
      ? Boolean(process.env.GROQ_API_KEY?.trim())
      : Boolean(process.env.AI_GATEWAY_MODEL?.trim());
  } catch {
    aiProvider = "unsupported";
  }

  try {
    const admin = createPlatformAdminClient();
    const since90 = countDaysAgo(90).toISOString();
    const since30 = countDaysAgo(30).toISOString();

    const [
      eventResult,
      aiResult,
      errorResult,
      profileCountResult,
      profileResult,
      businessCountResult,
      activeBusinessCountResult,
      organizationResult,
      bugResult,
      unresolvedBugResult,
      healthResult,
    ] = await Promise.all([
      admin.from("platform_events")
        .select("event_name,visitor_id,user_id,workspace_id,country_code,route,created_at")
        .gte("created_at", since90)
        .order("created_at", { ascending: false })
        .limit(30000),
      admin.from("platform_ai_requests")
        .select("user_id,provider,model,latency_ms,succeeded,failure_code,voice_mode,created_at")
        .gte("created_at", since30)
        .order("created_at", { ascending: false })
        .limit(10000),
      admin.from("platform_error_events")
        .select("fingerprint,source,route,error_name,error_code,status_code,created_at")
        .gte("created_at", since30)
        .order("created_at", { ascending: false })
        .limit(5000),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("profiles")
        .select("id,created_at")
        .gte("created_at", since90)
        .order("created_at", { ascending: true })
        .limit(10000),
      admin.from("organizations").select("id", { count: "exact", head: true }),
      admin.from("organizations").select("id", { count: "exact", head: true }).eq("is_archived", false),
      admin.from("organizations")
        .select("country_code,is_archived,created_at")
        .order("created_at", { ascending: false })
        .limit(10000),
      admin.from("site_feedback")
        .select("id", { count: "exact", head: true })
        .eq("category", "bug")
        .gte("created_at", since30),
      admin.from("site_feedback")
        .select("id", { count: "exact", head: true })
        .eq("category", "bug")
        .in("status", ["new", "reviewing"])
        .gte("created_at", since30),
      admin.from("platform_events").select("id", { count: "exact", head: true }),
    ]);

    const results = [
      eventResult, aiResult, errorResult, profileCountResult, profileResult,
      businessCountResult, activeBusinessCountResult, organizationResult,
      bugResult, unresolvedBugResult, healthResult,
    ];

    if (results.some((result) => result.error)) {
      metricsUnavailable = true;
    } else {
      events = (eventResult.data ?? []) as PlatformEvent[];
      aiRequests = (aiResult.data ?? []) as AIRequest[];
      platformErrors = (errorResult.data ?? []) as PlatformError[];
      totalAccounts = profileCountResult.count ?? 0;
      profiles = (profileResult.data ?? []) as Profile[];
      totalBusinesses = businessCountResult.count ?? 0;
      activeBusinesses = activeBusinessCountResult.count ?? 0;
      organizations = (organizationResult.data ?? []) as Organization[];
      bugFeedback30d = bugResult.count ?? 0;
      unresolvedBugFeedback = unresolvedBugResult.count ?? 0;
      databaseHealthy = true;
      telemetryReady = true;
    }
  } catch {
    metricsUnavailable = true;
  }

  const since30Time = countDaysAgo(30).getTime();
  const since7Time = countDaysAgo(7).getTime();
  const since24Time = countDaysAgo(1).getTime();
  const founderIds = new Set<string>();

  try {
    const admin = createPlatformAdminClient();
    const { data } = await admin.from("xiav_platform_admins").select("user_id");
    for (const row of data ?? []) founderIds.add(row.user_id as string);
  } catch {
    // Keep the analytics page usable if the optional founder exclusion query fails.
  }

  const recentEvents = events.filter((item) => new Date(item.created_at).getTime() >= since30Time);
  const pageViews = recentEvents.filter((item) => item.event_name === "page_view");
  const pageViewVisitors = new Set(
    pageViews.filter((item) => item.visitor_id).map((item) => item.visitor_id as string),
  );
  const signupStarts = recentEvents.filter((item) => item.event_name === "signup_started");
  const signupCompletions = recentEvents.filter((item) => item.event_name === "signup_completed");
  const convertedVisitorIds = new Set(
    signupCompletions.filter((item) => item.visitor_id).map((item) => item.visitor_id as string),
  );
  const startedVisitorIds = new Set(
    signupStarts.filter((item) => item.visitor_id).map((item) => item.visitor_id as string),
  );
  const convertedVisitors = new Set(Array.from(convertedVisitorIds).filter((id) => pageViewVisitors.has(id)));
  const startedVisitors = new Set(Array.from(startedVisitorIds).filter((id) => pageViewVisitors.has(id)));
  const completedAfterStart = Array.from(convertedVisitors).filter((id) => startedVisitors.has(id)).length;

  const activeEventNames = new Set([
    "page_view", "business_created", "product_created", "order_created", "login_completed",
  ]);
  const userActivity = new Map<string, number[]>();
  for (const event of events) {
    if (!event.user_id || founderIds.has(event.user_id) || !activeEventNames.has(event.event_name)) continue;
    const timestamp = new Date(event.created_at).getTime();
    const current = userActivity.get(event.user_id) ?? [];
    current.push(timestamp);
    userActivity.set(event.user_id, current);
  }
  for (const item of aiRequests) {
    if (!item.user_id || founderIds.has(item.user_id)) continue;
    const current = userActivity.get(item.user_id) ?? [];
    current.push(new Date(item.created_at).getTime());
    userActivity.set(item.user_id, current);
  }

  const activeUsers24h = Array.from(userActivity.values()).filter((times) => times.some((time) => time >= since24Time)).length;
  const activeUsers7d = Array.from(userActivity.values()).filter((times) => times.some((time) => time >= since7Time)).length;
  const activeUsers30d = Array.from(userActivity.values()).filter((times) => times.some((time) => time >= since30Time)).length;

  const cohortProfiles = profiles.filter((profile) => !founderIds.has(profile.id));
  const retentionWindows = [
    { day: 1, title: "D1", label: "Next-day return" },
    { day: 7, title: "D7", label: "7-day return" },
    { day: 30, title: "D30", label: "30-day return" },
  ];
  const retention = retentionWindows.map((window) => {
    const eligible = cohortProfiles.filter((profile) =>
      Date.now() - new Date(profile.created_at).getTime() >= (window.day + 1) * 24 * 60 * 60 * 1000
    );
    const retained = eligible.filter((profile) => {
      const targetDay = Math.floor(new Date(profile.created_at).getTime() / 86_400_000) + window.day;
      const nextDayStart = targetDay * 86_400_000;
      const nextDayEnd = nextDayStart + 86_400_000;
      return (userActivity.get(profile.id) ?? []).some((time) => time >= nextDayStart && time < nextDayEnd);
    }).length;
    return { ...window, eligible: eligible.length, retained, rate: percent(retained, eligible.length) };
  });

  const countryMap = new Map<string, { visitors: Set<string>; signups: number; businesses: number }>();
  function countryRow(code: string) {
    if (!countryMap.has(code)) countryMap.set(code, { visitors: new Set(), signups: 0, businesses: 0 });
    return countryMap.get(code)!;
  }
  for (const item of pageViews) {
    const code = item.country_code || "—";
    const row = countryRow(code);
    if (item.visitor_id) row.visitors.add(item.visitor_id);
  }
  for (const item of signupCompletions) {
    const row = countryRow(item.country_code || "—");
    row.signups += 1;
  }
  for (const item of organizations) {
    const row = countryRow((item.country_code || "—").trim());
    row.businesses += 1;
  }
  const countries = Array.from(countryMap.entries())
    .map(([code, value]) => ({ code, visitors: value.visitors.size, signups: value.signups, businesses: value.businesses }))
    .sort((a, b) => b.visitors + b.signups + b.businesses - (a.visitors + a.signups + a.businesses))
    .slice(0, 10);

  const routeCounts = new Map<string, number>();
  for (const item of pageViews) {
    routeCounts.set(item.route, (routeCounts.get(item.route) ?? 0) + 1);
  }
  const topRoutes = Array.from(routeCounts.entries())
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const dailyViews = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - 13 + index));
    const key = dayKey(date);
    return {
      key,
      label: shortDay(key),
      count: pageViews.filter((item) => dayKey(item.created_at) === key).length,
    };
  });
  const maxDailyViews = Math.max(1, ...dailyViews.map((item) => item.count));

  const latencies = aiRequests.map((item) => Number(item.latency_ms)).filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  const successfulAI = aiRequests.filter((item) => item.succeeded).length;
  const failedAI = aiRequests.length - successfulAI;
  const averageLatency = latencies.length
    ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
    : 0;
  const p95Latency = latencies.length ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)] : 0;
  const voiceRequests = aiRequests.filter((item) => item.voice_mode).length;
  const providerCounts = new Map<string, number>();
  for (const item of aiRequests) providerCounts.set(item.provider, (providerCounts.get(item.provider) ?? 0) + 1);

  const errorGroups = new Map<string, {
    fingerprint: string;
    source: string;
    route: string;
    errorName: string;
    errorCode: string | null;
    count: number;
    lastSeen: string;
  }>();
  for (const item of platformErrors) {
    const current = errorGroups.get(item.fingerprint);
    if (current) {
      current.count += 1;
      if (new Date(item.created_at).getTime() > new Date(current.lastSeen).getTime()) current.lastSeen = item.created_at;
    } else {
      errorGroups.set(item.fingerprint, {
        fingerprint: item.fingerprint,
        source: item.source,
        route: item.route,
        errorName: item.error_name,
        errorCode: item.error_code,
        count: 1,
        lastSeen: item.created_at,
      });
    }
  }
  const recurringErrors = Array.from(errorGroups.values())
    .sort((a, b) => b.count - a.count || new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
    .slice(0, 8);

  const businessesCreated30d = organizations.filter((item) => new Date(item.created_at).getTime() >= since30Time).length;
  const productsCreated30d = recentEvents.filter((item) => item.event_name === "product_created").length;
  const ordersCreated30d = recentEvents.filter((item) => item.event_name === "order_created").length;
  const newAccounts30d = profiles.filter((item) => new Date(item.created_at).getTime() >= since30Time).length;
  const serverErrors30d = platformErrors.filter((item) => item.source === "server").length;
  const aiErrorRate = aiRequests.length ? ((failedAI / aiRequests.length) * 100).toFixed(1) + "%" : "—";

  return (
    <FounderShell email={founder.email} active="intelligence">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">PLATFORM INTELLIGENCE</p>
          <h1>Understand the whole XiAV platform.</h1>
          <p>Traffic, adoption, retention, business activity, AI quality and reliability in one place.</p>
        </div>
        <span className="founder-date">Last 30 days · refreshed on page load</span>
      </div>

      {metricsUnavailable ? (
        <div className="founder-warning" role="status">
          Platform analytics could not be read. Check the server-side database read permissions and confirm the platform intelligence tables are available.
        </div>
      ) : null}

      <section className="founder-health-strip" aria-label="Live platform health">
        <div className={databaseHealthy ? "founder-health-item good" : "founder-health-item bad"}>
          <i /> <span>Database</span><strong>{databaseHealthy ? "Connected" : "Unavailable"}</strong>
        </div>
        <div className={aiConfigured ? "founder-health-item good" : "founder-health-item bad"}>
          <i /> <span>AI provider</span><strong>{aiProvider} · {aiConfigured ? "configured" : "check setup"}</strong>
        </div>
        <div className={telemetryReady ? "founder-health-item good" : "founder-health-item bad"}>
          <i /> <span>Telemetry</span><strong>{telemetryReady ? "Collecting" : "Not ready"}</strong>
        </div>
        <div className="founder-health-item neutral">
          <i /> <span>Server errors</span><strong>{serverErrors30d.toLocaleString()} · 30d</strong>
        </div>
      </section>

      <section className="founder-metric-grid founder-metric-grid-five">
        <article className="founder-metric-card">
          <span>Page views</span><strong>{pageViews.length.toLocaleString()}</strong><small>Last 30 days</small>
        </article>
        <article className="founder-metric-card">
          <span>Unique visitors</span><strong>{pageViewVisitors.size.toLocaleString()}</strong><small>Pseudonymous first-party visitors · 30d</small>
        </article>
        <article className="founder-metric-card">
          <span>New accounts</span><strong>{newAccounts30d.toLocaleString()}</strong><small>{totalAccounts.toLocaleString()} registered overall</small>
        </article>
        <article className="founder-metric-card">
          <span>Visitor → signup</span><strong>{percent(convertedVisitors.size, pageViewVisitors.size)}</strong><small>{convertedVisitors.size} converted visitor IDs</small>
        </article>
        <article className="founder-metric-card">
          <span>Active users</span><strong>{activeUsers30d.toLocaleString()}</strong><small>Returned in the last 30 days</small>
        </article>
      </section>

      <section className="founder-intelligence-grid">
        <article className="founder-panel">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">ACQUISITION</span><h2>Website traffic</h2></div>
            <span className="founder-panel-total">{pageViews.length.toLocaleString()} <small>page views / 30d</small></span>
          </div>
          <div className="founder-chart founder-traffic-chart" role="img" aria-label="Daily page views over the last fourteen days">
            {dailyViews.map((day) => (
              <div className="founder-chart-column" key={day.key} title={day.label + ": " + day.count + " page views"}>
                <strong>{day.count || ""}</strong>
                <span className="founder-chart-track"><i style={{ height: (day.count / maxDailyViews * 100) + "%" }} /></span>
                <small>{day.label}</small>
              </div>
            ))}
          </div>
          <div className="founder-route-list">
            <strong>Most visited areas</strong>
            {topRoutes.length ? topRoutes.map((item) => (
              <div className="founder-route-row" key={item.route}>
                <code>{item.route}</code><span>{item.count.toLocaleString()}</span>
              </div>
            )) : <p className="founder-panel-note">No first-party page views recorded yet.</p>}
          </div>
        </article>

        <article className="founder-panel">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">CONVERSION</span><h2>Visitor to registered user</h2></div>
          </div>
          <div className="founder-funnel">
            <div><span>Visitors</span><strong>{pageViewVisitors.size.toLocaleString()}</strong><i style={{ width: "100%" }} /></div>
            <div><span>Started signup</span><strong>{startedVisitors.size.toLocaleString()}</strong><i style={{ width: percent(startedVisitors.size, pageViewVisitors.size) }} /></div>
            <div><span>Completed signup</span><strong>{convertedVisitors.size.toLocaleString()}</strong><i style={{ width: percent(convertedVisitors.size, pageViewVisitors.size) }} /></div>
          </div>
          <div className="founder-conversion-pair">
            <div><strong>{percent(startedVisitors.size, pageViewVisitors.size)}</strong><span>Visitor → signup start</span></div>
            <div><strong>{percent(completedAfterStart, startedVisitors.size)}</strong><span>Signup start → complete</span></div>
          </div>
          <p className="founder-panel-note">Conversion joins use a random first-party visitor ID held in a secure, 90-day cookie. Accounts without a matching visitor cookie are excluded from the visitor conversion numerator.</p>
        </article>
      </section>

      <section className="founder-panel founder-retention-panel">
        <div className="founder-panel-heading">
          <div><span className="founder-eyebrow">RETENTION</span><h2>Do people come back?</h2></div>
          <span className="founder-panel-total">{activeUsers24h} <small>active today</small></span>
        </div>
        <div className="founder-retention-metrics">
          <div><strong>{activeUsers24h.toLocaleString()}</strong><span>DAU · 24 hours</span></div>
          <div><strong>{activeUsers7d.toLocaleString()}</strong><span>WAU · 7 days</span></div>
          <div><strong>{activeUsers30d.toLocaleString()}</strong><span>MAU · 30 days</span></div>
        </div>
        <div className="founder-retention-grid">
          {retention.map((item) => (
            <div key={item.title}>
              <span>{item.title}</span><strong>{item.rate}</strong>
              <small>{item.retained} of {item.eligible} eligible accounts returned on day {item.day}</small>
            </div>
          ))}
        </div>
        <p className="founder-panel-note">Retention is based on signed-in web page views, AI requests and recorded business activity. Each cohort rate counts users active on the exact day after registration; cohorts too new to reach that day are excluded. Founder accounts are excluded.</p>
      </section>

      <section className="founder-panel">
        <div className="founder-panel-heading">
          <div><span className="founder-eyebrow">GEOGRAPHIC ADOPTION</span><h2>Where XiAV is being used</h2></div>
          <span className="founder-panel-total">{countries.length} <small>countries with activity</small></span>
        </div>
        {countries.length ? (
          <div className="founder-table-wrap">
            <table className="founder-data-table">
              <thead><tr><th>Country</th><th>Visitors</th><th>Signups</th><th>Businesses</th></tr></thead>
              <tbody>
                {countries.map((item) => (
                  <tr key={item.code}>
                    <td><strong>{item.code}</strong></td>
                    <td>{item.visitors.toLocaleString()}</td>
                    <td>{item.signups.toLocaleString()}</td>
                    <td>{item.businesses.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="founder-panel-note">Country-level activity will appear after new visitors and registrations are recorded.</p>
        )}
        <p className="founder-panel-note">Visitor country is estimated from Vercel's country header. It is approximate and may be affected by VPNs or network routing. Business country comes from the country selected in each business profile.</p>
      </section>

      <section className="founder-intelligence-grid">
        <article className="founder-panel">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">BUSINESS ACTIVITY</span><h2>Workspaces doing work</h2></div>
          </div>
          <div className="founder-activity-grid">
            <div><strong>{totalBusinesses.toLocaleString()}</strong><span>Businesses total</span></div>
            <div><strong>{activeBusinesses.toLocaleString()}</strong><span>Active businesses</span></div>
            <div><strong>{businessesCreated30d.toLocaleString()}</strong><span>Businesses created · 30d</span></div>
            <div><strong>{productsCreated30d.toLocaleString()}</strong><span>Products added · 30d</span></div>
            <div><strong>{ordersCreated30d.toLocaleString()}</strong><span>Orders created · 30d</span></div>
            <div><strong>{newAccounts30d.toLocaleString()}</strong><span>New accounts · 30d</span></div>
          </div>
          <p className="founder-panel-note">Business, product and order creation are recorded by database triggers, so this does not depend on a particular screen or client.</p>
        </article>

        <article className="founder-panel">
          <div className="founder-panel-heading">
            <div><span className="founder-eyebrow">AI QUALITY</span><h2>XiAV AI performance</h2></div>
          </div>
          <div className="founder-ai-grid">
            <div><strong>{aiRequests.length.toLocaleString()}</strong><span>AI requests · 30d</span></div>
            <div><strong>{percent(successfulAI, aiRequests.length)}</strong><span>Success rate</span></div>
            <div><strong>{formatLatency(averageLatency)}</strong><span>Average latency</span></div>
            <div><strong>{formatLatency(p95Latency)}</strong><span>95th percentile</span></div>
            <div><strong>{voiceRequests.toLocaleString()}</strong><span>Voice requests</span></div>
            <div><strong>{failedAI.toLocaleString()}</strong><span>Failed requests · {aiErrorRate}</span></div>
          </div>
          <div className="founder-provider-list">
            {Array.from(providerCounts.entries()).map(([provider, count]) => (
              <span key={provider}>{provider}: <strong>{count.toLocaleString()}</strong></span>
            ))}
          </div>
          <p className="founder-panel-note">Only provider, model, duration and outcome are stored. Prompts, spoken transcripts, AI replies and business tool payloads are never collected.</p>
        </article>
      </section>

      <section className="founder-panel">
        <div className="founder-panel-heading">
          <div><span className="founder-eyebrow">PRODUCT RELIABILITY</span><h2>Recurring errors and reported bugs</h2></div>
          <Link href="/founder/feedback">Open feedback inbox →</Link>
        </div>
        <div className="founder-feedback-stats founder-error-stats">
          <div><strong>{platformErrors.length.toLocaleString()}</strong><span>Captured errors · 30d</span></div>
          <div><strong>{serverErrors30d.toLocaleString()}</strong><span>Server exceptions</span></div>
          <div><strong>{bugFeedback30d.toLocaleString()}</strong><span>Visitor bug reports</span></div>
          <div><strong>{unresolvedBugFeedback.toLocaleString()}</strong><span>New / reviewing bugs</span></div>
        </div>
        {recurringErrors.length ? (
          <div className="founder-error-list">
            {recurringErrors.map((item) => (
              <div key={item.fingerprint}>
                <div><strong>{item.errorName}</strong><span>{item.source}</span></div>
                <code>{item.route}</code>
                <small>{item.count} occurrence{item.count === 1 ? "" : "s"} · last seen {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.lastSeen))}</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="founder-panel-note">No server or client exceptions have been captured in the last 30 days. Reported feedback bugs are counted separately.</p>
        )}
      </section>

      <section className="founder-panel">
        <div className="founder-panel-heading">
          <div>
            <span className="founder-eyebrow">INDEPENDENT UPTIME</span>
            <h2>Is XiAV reachable from outside?</h2>
          </div>
          <span className={`founder-health-item ${uptimeSummary?.status === "up" ? "good" : uptimeSummary?.status === "down" ? "bad" : "neutral"}`}>
            <i /> <strong>{uptimeSummary?.status === "up" ? "Operational" : uptimeSummary?.status === "down" ? "Unavailable" : "No current signal"}</strong>
          </span>
        </div>
        <div className="founder-feedback-stats founder-error-stats">
          <div><strong>{uptimeSummary?.uptime24hPct == null ? "—" : uptimeSummary.uptime24hPct.toFixed(2) + "%"}</strong><span>Estimated availability · 24h</span></div>
          <div><strong>{uptimeSummary?.uptime7dPct == null ? "—" : uptimeSummary.uptime7dPct.toFixed(2) + "%"}</strong><span>Estimated availability · 7d</span></div>
          <div><strong>{uptimeSummary?.averageResponseMs24h == null ? "—" : Math.round(uptimeSummary.averageResponseMs24h).toLocaleString() + " ms"}</strong><span>Average successful response · 24h</span></div>
          <div><strong>{uptimeSummary ? uptimeSummary.failures24h.toLocaleString() : "—"}</strong><span>Failed external probes · 24h</span></div>
        </div>
        {uptimeSummary?.latestCheck ? (
          <p className="founder-panel-note">
            Last independent check: {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(uptimeSummary.latestCheck.checkedAt))}
            {" · "}{uptimeSummary.latestCheck.responseMs.toLocaleString()} ms
            {uptimeSummary.latestCheck.httpStatus ? " · HTTP " + uptimeSummary.latestCheck.httpStatus : ""}
            {uptimeSummary.latestCheck.failureCode ? " · " + uptimeSummary.latestCheck.failureCode : ""}
          </p>
        ) : (
          <p className="founder-panel-note">The external monitor has not supplied its first check yet, or its summary endpoint is temporarily unreachable. A stale monitor is shown as unknown rather than healthy.</p>
        )}
        {uptimeSummary?.history24h?.length ? (
          <div className="founder-route-list">
            <strong>Hourly probe history · last 24 hours</strong>
            {uptimeSummary.history24h.slice(-12).map((item) => (
              <div className="founder-route-row" key={item.hour}>
                <code>{new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(item.hour))} UTC</code>
                <span>{item.success_percent.toFixed(1)}% · {item.checks} probes</span>
              </div>
            ))}
          </div>
        ) : null}
        <p className="founder-panel-note">Checks run independently every five minutes. This is an estimate: brief outages between checks can be missed, and missing or stale checks are treated as unknown. The monitor retains 30 days of probe history.</p>
      </section>

      <section className="founder-panel founder-next-panel">
        <div>
          <span className="founder-eyebrow">MEASUREMENT NOTES</span>
          <h2>What these numbers mean</h2>
          <p>First-party page-view, registration, AI and error collection begins from this release. Older visits are not backfilled into these tables. Vercel Web Analytics remains enabled separately. Database and AI configuration checks are live snapshots. Independent five-minute probes now measure external reachability and database readiness, with missed or stale checks clearly marked as unknown.</p>
        </div>
        <Link className="founder-primary-link" href="/founder">Back to overview</Link>
      </section>
    </FounderShell>
  );
}
