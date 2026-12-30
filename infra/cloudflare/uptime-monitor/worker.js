const TARGET_URL = "https://xiav.business/api/platform-health";
const CHECK_TIMEOUT_MS = 10000;
const RETENTION_DAYS = 30;
const MONITOR_NAME = "xiav-platform-uptime";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "Content-Type",
    },
  });
}

async function runCheck(env) {
  const startedAt = Date.now();
  let responseMs = 0;
  let httpStatus = null;
  let status = 0;
  let failureCode = null;

  try {
    const response = await fetch(TARGET_URL, {
      method: "GET",
      redirect: "follow",
      headers: {
        accept: "application/json",
        "user-agent": "XiAV-External-Uptime-Monitor/1.0",
      },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      cf: { cacheTtl: 0, cacheEverything: false },
    });

    httpStatus = response.status;
    const health = await response.json().catch(() => null);
    responseMs = Math.max(0, Date.now() - startedAt);

    if (
      response.ok &&
      health?.ok === true &&
      health?.checks?.application === "ok" &&
      health?.checks?.database === "ok"
    ) {
      status = 1;
    } else if (!response.ok) {
      failureCode = "HttpStatus";
    } else if (health?.checks?.database !== "ok") {
      failureCode = "DatabaseUnavailable";
    } else {
      failureCode = "InvalidHealthResponse";
    }
  } catch (error) {
    responseMs = Math.max(0, Date.now() - startedAt);
    failureCode = error?.name === "TimeoutError" || error?.name === "AbortError"
      ? "Timeout"
      : "ConnectionError";
  }

  const checkedAt = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO uptime_checks (checked_at, status, response_ms, http_status, failure_code) VALUES (?, ?, ?, ?, ?)",
  ).bind(checkedAt, status, responseMs, httpStatus, failureCode).run();

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare("DELETE FROM uptime_checks WHERE checked_at < ?").bind(cutoff).run();

  return { checkedAt, status: status === 1 ? "up" : "down", responseMs, httpStatus, failureCode };
}

async function buildSummary(env) {
  const now = Date.now();
  const since24h = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [latest, day, week, history] = await Promise.all([
    env.DB.prepare(
      "SELECT checked_at, status, response_ms, http_status, failure_code FROM uptime_checks ORDER BY checked_at DESC LIMIT 1",
    ).first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS checks, COALESCE(SUM(status), 0) AS successful, ROUND(AVG(status) * 100, 2) AS success_percent, SUM(CASE WHEN status = 0 THEN 1 ELSE 0 END) AS failures, ROUND(AVG(CASE WHEN status = 1 THEN response_ms END)) AS avg_response_ms FROM uptime_checks WHERE checked_at >= ?",
    ).bind(since24h).first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS checks, COALESCE(SUM(status), 0) AS successful, ROUND(AVG(status) * 100, 2) AS success_percent FROM uptime_checks WHERE checked_at >= ?",
    ).bind(since7d).first(),
    env.DB.prepare(
      "SELECT strftime('%Y-%m-%dT%H:00:00Z', checked_at) AS hour, COUNT(*) AS checks, ROUND(AVG(status) * 100, 2) AS success_percent, ROUND(AVG(CASE WHEN status = 1 THEN response_ms END)) AS avg_response_ms FROM uptime_checks WHERE checked_at >= ? GROUP BY hour ORDER BY hour ASC",
    ).bind(since24h).all(),
  ]);

  const latestTime = latest?.checked_at ? Date.parse(latest.checked_at) : 0;
  const fresh = latestTime > 0 && now - latestTime <= 15 * 60 * 1000;
  const availability = !fresh
    ? "unknown"
    : Number(latest.status) === 1
      ? "up"
      : "down";

  return {
    monitor: MONITOR_NAME,
    target: "xiav.business",
    frequencyMinutes: 5,
    status: availability,
    latestCheck: latest ? {
      checkedAt: latest.checked_at,
      status: Number(latest.status) === 1 ? "up" : "down",
      responseMs: Number(latest.response_ms),
      httpStatus: latest.http_status === null ? null : Number(latest.http_status),
      failureCode: latest.failure_code || null,
    } : null,
    uptime24hPct: day?.checks ? Number(day.success_percent) : null,
    uptime7dPct: week?.checks ? Number(week.success_percent) : null,
    checks24h: Number(day?.checks || 0),
    failures24h: Number(day?.failures || 0),
    averageResponseMs24h: day?.avg_response_ms === null ? null : Number(day?.avg_response_ms),
    checks7d: Number(week?.checks || 0),
    history24h: history?.results || [],
    limitations: "Five-minute external probes estimate availability; outages shorter than the probe interval can be missed. Missing or stale probes are reported as unknown.",
  };
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runCheck(env));
  },

  async fetch(request, env) {
    if (request.method === "OPTIONS") return jsonResponse({ ok: true });
    if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405);

    const pathname = new URL(request.url).pathname;
    if (pathname === "/summary") {
      try {
        return jsonResponse(await buildSummary(env));
      } catch {
        return jsonResponse({ error: "Monitor data is temporarily unavailable." }, 503);
      }
    }

    if (pathname === "/" || pathname === "/health") {
      return jsonResponse({ ok: true, monitor: MONITOR_NAME });
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};
