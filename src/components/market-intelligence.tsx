"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

type WorkspaceChoice = { id: string; name: string };
type MarketSource = {
  title: string;
  source: string;
  publishedAt: string;
  url: string;
};
type MarketReport = {
  id: string;
  report_title: string;
  market_focus: string;
  geography: string;
  report_content: string;
  source_items: MarketSource[];
  source_count: number;
  period_days: number;
  model: string;
  generated_at: string;
  created_at: string;
};

export function MarketIntelligence({ workspaces }: { workspaces: WorkspaceChoice[] }) {
  const [workspaceId, setWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0].id : "");
  const [marketFocus, setMarketFocus] = useState("");
  const [geography, setGeography] = useState("");
  const [reports, setReports] = useState<MarketReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [loadingReports, setLoadingReports] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState("");

  const selectedReport = useMemo(
    () => reports.find((report) => report.id === selectedReportId) ?? reports[0] ?? null,
    [reports, selectedReportId],
  );

  useEffect(() => {
    if (!workspaceId) {
      setReports([]);
      setSelectedReportId("");
      return;
    }

    let cancelled = false;
    setLoadingReports(true);
    fetch("/api/market-intelligence?workspaceId=" + encodeURIComponent(workspaceId), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as
          | { ok?: boolean; reports?: MarketReport[]; error?: string }
          | null;
        if (!response.ok || !result?.ok) {
          throw new Error(result?.error || "Saved market reports could not be loaded.");
        }
        if (!cancelled) {
          const loaded = Array.isArray(result.reports) ? result.reports : [];
          setReports(loaded);
          setSelectedReportId(loaded[0]?.id ?? "");
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setReports([]);
          setSelectedReportId("");
          setNotice(error instanceof Error ? error.message : "Saved market reports could not be loaded.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });

    return () => { cancelled = true; };
  }, [workspaceId]);

  async function runResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generating) return;
    if (!workspaceId) {
      setNotice("Choose the business workspace first.");
      return;
    }
    if (marketFocus.trim().length < 2) {
      setNotice("Enter a market or industry to investigate.");
      return;
    }

    setGenerating(true);
    setNotice("XiAV is gathering recent public headlines and checking the selected workspace's inventory and sales records…");
    try {
      const response = await fetch("/api/market-intelligence", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          marketFocus: marketFocus.trim().slice(0, 180),
          geography: geography.trim().slice(0, 120),
        }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; report?: MarketReport; toolsUsed?: string[]; error?: string }
        | null;

      if (!response.ok || !result?.ok || !result.report) {
        setNotice(result?.error || "XiAV could not complete this market scan. No report was saved.");
        return;
      }

      setReports((previous) =>
        [result.report as MarketReport, ...previous.filter((item) => item.id !== result.report?.id)].slice(0, 15),
      );
      setSelectedReportId(result.report.id);
      const checks = Array.isArray(result.toolsUsed) ? result.toolsUsed.length : 0;
      setNotice("Market report saved. " + result.report.source_count + " recent headlines were reviewed. " + checks + " authorised workspace read(s) were used. Nothing was published or changed in business records.");
    } catch {
      setNotice("XiAV could not reach the market research service. No business records were changed.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="market-intelligence-panel" aria-labelledby="market-intelligence-title">
      <div className="market-intelligence-heading">
        <div>
          <p className="eyebrow">MARKET INTELLIGENCE · RESEARCH WORKFORCE</p>
          <h2 id="market-intelligence-title">Understand the market before you market.</h2>
          <p className="muted">
            XiAV scans public headlines from the last seven days and compares the signals with the selected business's own inventory and recent orders.
          </p>
        </div>
        <span className="marketing-agent-status">Read-only research</span>
      </div>

      <div className="market-intelligence-safety">
        <strong>Evidence first. Recommendations second. Owner decides.</strong>
        <p>
          Headlines are early signals, not proof of market-wide trends. XiAV does not publish, contact competitors, collect private competitor data or change business records.
        </p>
      </div>

      <form className="market-intelligence-form" onSubmit={runResearch}>
        <label className="marketing-field">
          <span>Business workspace</span>
          <select
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
            disabled={generating}
            required
          >
            <option value="">Choose a business workspace</option>
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
            ))}
          </select>
        </label>

        <label className="marketing-field">
          <span>Market or industry to investigate</span>
          <input
            value={marketFocus}
            onChange={(event) => setMarketFocus(event.target.value)}
            maxLength={180}
            minLength={2}
            required
            placeholder="e.g. maize trading, hardware retail, mobile money, clothing"
            disabled={generating}
          />
          <small>Use a clear topic or product category. Avoid entering private customer or supplier details.</small>
        </label>

        <label className="marketing-field">
          <span>Geography <small>(optional)</small></span>
          <input
            value={geography}
            onChange={(event) => setGeography(event.target.value)}
            maxLength={120}
            placeholder="e.g. Uganda, Eastern Uganda, Kenya and Tanzania"
            disabled={generating}
          />
          <small>Leave blank to use the country registered on this business workspace.</small>
        </label>

        <div className="market-intelligence-actions">
          <button className="button button-primary" type="submit" disabled={generating || !workspaceId || marketFocus.trim().length < 2}>
            {generating ? "Researching market…" : "Research market now"}
          </button>
        </div>
      </form>

      <p className="marketing-agent-notice" role="status" aria-live="polite">
        {notice || "This first version runs when you request it. Overnight monitoring and automatic morning briefings are not enabled yet."}
      </p>

      <section className="market-intelligence-history" aria-label="Saved market intelligence reports">
        <div className="market-intelligence-history-heading">
          <div>
            <p className="eyebrow">YOUR RESEARCH HISTORY</p>
            <h3>Saved market reports</h3>
          </div>
          <span className="marketing-agent-status">{reports.length} reports</span>
        </div>
        {loadingReports ? (
          <p className="marketing-agent-review-note">Loading saved reports…</p>
        ) : reports.length === 0 ? (
          <p className="marketing-agent-review-note">No market reports yet. Run your first scan above.</p>
        ) : (
          <div className="market-intelligence-report-list">
            {reports.map((report) => (
              <button
                className={"market-intelligence-report-item" + (selectedReportId === report.id ? " is-selected" : "")}
                type="button"
                key={report.id}
                onClick={() => setSelectedReportId(report.id)}
              >
                <span>
                  <strong>{report.market_focus}</strong>
                  <small>{report.geography} · {report.source_count} headlines · {new Date(report.created_at).toLocaleString()}</small>
                </span>
                <span className="market-intelligence-open">{selectedReportId === report.id ? "Viewing" : "Read report"}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedReport && (
        <article className="market-intelligence-report" aria-label="Selected market intelligence report">
          <div className="market-intelligence-report-heading">
            <div>
              <p className="eyebrow">SEVEN-DAY MARKET BRIEF · OWNER REVIEW</p>
              <h3>{selectedReport.report_title}</h3>
              <p className="muted">{selectedReport.geography} · Generated {new Date(selectedReport.generated_at).toLocaleString()}</p>
            </div>
            <span className="marketing-agent-status">{selectedReport.source_count} sources</span>
          </div>

          <pre className="market-intelligence-report-content">{selectedReport.report_content}</pre>

          <div className="market-intelligence-sources">
            <h4>Source headlines</h4>
            <p className="marketing-agent-review-note">These are the headlines supplied to XiAV, not full article text. Open the source to check the original context before making a business decision.</p>
            <ol>
              {selectedReport.source_items.map((source, index) => (
                <li key={source.url + index}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.title}
                  </a>
                  <span>{source.source} · {new Date(source.publishedAt).toLocaleString()}</span>
                </li>
              ))}
            </ol>
          </div>
        </article>
      )}
    </section>
  );
}
