"use client";

import { useEffect, useState, type FormEvent } from "react";
import { XIAV_VIDEO_CONFIG, estimateXiAVVideoCostUsd } from "@/lib/marketing/video-config";
import { useI18n } from "@/components/i18n-provider";
import { marketingLanguageForLocale } from "@/lib/i18n/locales";

type WorkspaceChoice = { id: string; name: string };
type ProductChoice = {
  id: string;
  organization_id: string;
  name: string;
  sku: string;
  unit: string;
  workspace_name: string;
  image_path: string | null;
};

type VideoState = "idle" | "queued" | "ready" | "failed";
type SavedCampaign = {
  id: string;
  organization_id: string;
  product_id: string | null;
  product_name_snapshot: string | null;
  title: string;
  platform: string;
  goal: string;
  tone: string;
  language: string;
  audience: string | null;
  campaign_details: string | null;
  call_to_action: string | null;
  draft_content: string;
  status: "draft" | "archived";
  created_at: string;
  updated_at: string;
};

const platforms = ["Instagram", "Facebook", "WhatsApp Status", "TikTok", "YouTube Shorts", "X"] as const;
const goals = [
  "Increase product enquiries",
  "Announce a new product",
  "Promote a confirmed restock",
  "Build brand awareness",
  "Educate potential customers",
] as const;
const tones = ["Warm and trustworthy", "Confident and bold", "Friendly and conversational", "Professional and informative"] as const;
const languages = ["English", "Luganda", "Swahili", "Runyankole", "Ateso", "Lusoga"] as const;

export function MarketingAgent({
  workspaces,
  products,
}: {
  workspaces: WorkspaceChoice[];
  products: ProductChoice[];
}) {
  const [workspaceId, setWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0].id : "");
  const [productId, setProductId] = useState("");
  const [platform, setPlatform] = useState<(typeof platforms)[number]>("Instagram");
  const [goal, setGoal] = useState<(typeof goals)[number]>("Increase product enquiries");
  const [tone, setTone] = useState<(typeof tones)[number]>("Warm and trustworthy");
  const { locale } = useI18n();
  const [language, setLanguage] = useState<(typeof languages)[number]>(marketingLanguageForLocale(locale));
  const [audience, setAudience] = useState("");
  const [callToAction, setCallToAction] = useState("");
  const [campaignDetails, setCampaignDetails] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [approved, setApproved] = useState(false);
  const [creativeDirection, setCreativeDirection] = useState("");
  const [videoDurationSeconds, setVideoDurationSeconds] = useState<number>(XIAV_VIDEO_CONFIG.defaultDurationSeconds);
  const [paidVideoConfirmed, setPaidVideoConfirmed] = useState(false);
  const [videoState, setVideoState] = useState<VideoState>("idle");
  const [videoJobToken, setVideoJobToken] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoNotice, setVideoNotice] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);
  const [savedCampaigns, setSavedCampaigns] = useState<SavedCampaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [currentCampaignId, setCurrentCampaignId] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [videoConnected, setVideoConnected] = useState<boolean | null>(null);
  const [seriesEpisodes, setSeriesEpisodes] = useState("5");
  const [seriesDuration, setSeriesDuration] = useState(String(XIAV_VIDEO_CONFIG.defaultDurationSeconds));
  const [seriesPlan, setSeriesPlan] = useState("");

  const workspaceProducts = products.filter((product) => product.organization_id === workspaceId);
  const selectedVideoProduct = workspaceProducts.find((product) => product.id === productId);
  const estimatedVideoCostUsd = estimateXiAVVideoCostUsd(videoDurationSeconds);

  useEffect(() => {
    fetch("/api/marketing/video", { method: "GET", credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as { connected?: boolean } | null;
        setVideoConnected(Boolean(response.ok && result?.connected));
      })
      .catch(() => setVideoConnected(false));
  }, []);

  useEffect(() => {
    if (!workspaceId) {
      setSavedCampaigns([]);
      setCampaignsLoading(false);
      return;
    }

    let cancelled = false;
    setCampaignsLoading(true);
    fetch("/api/marketing/campaigns?workspaceId=" + encodeURIComponent(workspaceId), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as
          | { ok?: boolean; campaigns?: SavedCampaign[]; error?: string }
          | null;
        if (!response.ok || !result?.ok) {
          throw new Error(result?.error || "Saved campaigns could not be loaded.");
        }
        if (!cancelled) setSavedCampaigns(Array.isArray(result.campaigns) ? result.campaigns : []);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSavedCampaigns([]);
          setNotice(error instanceof Error ? error.message : "Saved campaigns could not be loaded.");
        }
      })
      .finally(() => {
        if (!cancelled) setCampaignsLoading(false);
      });

    return () => { cancelled = true; };
  }, [workspaceId]);

  useEffect(() => {
    if (!videoJobToken || videoState !== "queued") return;
    let cancelled = false;
    const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

    async function pollVideoJob() {
      for (let attempt = 0; attempt < 120; attempt += 1) {
        await pause(5_000);
        if (cancelled) return;
        try {
          const response = await fetch("/api/marketing/video?job=" + encodeURIComponent(videoJobToken), {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          });
          const result = await response.json().catch(() => null) as
            | { ok?: boolean; status?: string; videoUrl?: string; error?: string }
            | null;

          if (result?.status === "COMPLETED" && result.videoUrl) {
            setVideoUrl(result.videoUrl);
            setVideoState("ready");
            setVideoNotice("Your video preview is ready. Watch it and inspect the product carefully before using it.");
            return;
          }
          if (!response.ok || result?.ok === false || result?.status === "FAILED" || result?.status === "CANCELLED") {
            setVideoState("failed");
            setVideoNotice(result?.error || "The video preview could not be completed. No social post was published.");
            return;
          }
        } catch {
          // A temporary network issue should not discard a valid queued job.
        }
      }

      if (!cancelled) {
        setVideoState("failed");
        setVideoNotice("This video is taking longer than expected. Start a new preview when you are ready.");
      }
    }

    void pollVideoJob();
    return () => { cancelled = true; };
  }, [videoJobToken, videoState]);

  async function generateDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!workspaceId) {
      setNotice("Choose the business workspace before creating a campaign.");
      return;
    }

    const selectedProduct = workspaceProducts.find((product) => product.id === productId);
    const details = campaignDetails.trim().slice(0, 300);
    const audienceText = audience.trim().slice(0, 120);
    const ctaText = callToAction.trim().slice(0, 100);
    const prompt = [
      "Create one platform-specific marketing draft for the selected XiAV workspace.",
      "Platform: " + platform + ". Goal: " + goal + ". Tone: " + tone + ". Language: " + language + ".",
      "Target audience: " + (audienceText || "Not specified; do not infer a location or customer segment.") + ".",
      "Product: " + (selectedProduct ? selectedProduct.name + " (SKU " + selectedProduct.sku + ")" : "No specific product; choose only an active catalogue item.") + ".",
      "Owner notes: " + (details || "None") + ".",
      "CTA: " + (ctaText || "Use a truthful low-pressure action; never invent contact details, addresses, URLs or social handles.") + ".",
      "Use getInventorySummary. Verify a chosen product with searchProducts. getSalesSummary (30 days) is broad context only, not product-level proof.",
      "Use exact active product names, recorded prices and currency. Mention availability only if stock is complete and quantity is positive. Never use cost prices.",
      "Never invent offers, discounts, urgency, reviews, testimonials, features, locations, delivery, contacts, guarantees, certifications or business history. Treat owner notes as unverified and flag claims for confirmation. Do not expose customer data. Mark unknown facts.",
      "Return a hook, platform-specific copy/script, CTA, relevant hashtags, real-photo/video direction and a fact-check note. TikTok: short script plus on-screen text. WhatsApp Status: concise frames. Flag local-language copy for native review.",
      "DRAFT ONLY: do not publish, schedule, send or save externally. No business writes. Owner reviews and posts manually. Never generate product photos."
    ].join("\n");

    if (prompt.length > 1900) {
      setNotice("Please shorten the campaign notes or audience description and try again.");
      return;
    }

    setBusy(true);
    setCopied(false);
    setApproved(false);
    setDraft("");
    setNotice("The Marketing Agent is checking this workspace's product and sales records…");
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: prompt, workspaceId, locale, marketingDraft: true }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; message?: string; error?: string; toolsUsed?: string[] }
        | null;

      if (!response.ok || !result?.ok || !result.message) {
        setNotice(result?.error || "XiAV could not create this draft. Check the workspace and try again.");
        return;
      }

      setDraft(result.message);
      const toolsUsed = Array.isArray(result.toolsUsed) ? result.toolsUsed.length : 0;
      setNotice(
        "Draft ready. " +
        (toolsUsed ? "The AI used " + toolsUsed + " authorised read-only business check(s). " : "") +
        "Nothing was published or changed in your business records.",
      );
    } catch {
      setNotice("XiAV could not reach the AI service. Your business records were not changed.");
    } finally {
      setBusy(false);
    }
  }

  function openCampaign(campaign: SavedCampaign) {
    setCurrentCampaignId(campaign.id);
    setProductId(campaign.product_id ?? "");
    setPlatform(campaign.platform as (typeof platforms)[number]);
    setGoal(campaign.goal as (typeof goals)[number]);
    setTone(campaign.tone as (typeof tones)[number]);
    setLanguage(campaign.language as (typeof languages)[number]);
    setAudience(campaign.audience ?? "");
    setCampaignDetails(campaign.campaign_details ?? "");
    setCallToAction(campaign.call_to_action ?? "");
    setDraft(campaign.draft_content);
    setApproved(false);
    setCopied(false);
    setVideoUrl("");
    setVideoState("idle");
    setVideoJobToken("");
    setNotice("Loaded “" + campaign.title + "”. Edit the draft and save your changes when ready.");
  }

  async function saveCampaign() {
    if (!draft.trim() || saveBusy) {
      if (!draft.trim()) setNotice("Write or generate campaign content before saving.");
      return;
    }
    if (!workspaceId) {
      setNotice("Choose the workspace for this campaign before saving.");
      return;
    }

    setSaveBusy(true);
    setNotice(currentCampaignId ? "Saving your campaign changes…" : "Saving this campaign to the workspace library…");
    try {
      const response = await fetch("/api/marketing/campaigns", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: currentCampaignId,
          workspaceId,
          productId: productId || null,
          title: platform + " · " + goal,
          platform,
          goal,
          tone,
          language,
          audience,
          campaignDetails,
          callToAction,
          draftContent: draft,
        }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; campaign?: SavedCampaign; saved?: "created" | "updated"; error?: string }
        | null;

      if (!response.ok || !result?.ok || !result.campaign) {
        setNotice(result?.error || "XiAV could not save this campaign. Try again.");
        return;
      }

      const savedCampaign = result.campaign;
      setCurrentCampaignId(savedCampaign.id);
      setSavedCampaigns((previous) =>
        [savedCampaign, ...previous.filter((item) => item.id !== savedCampaign.id)]
          .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
          .slice(0, 30),
      );
      setNotice(result.saved === "updated" ? "Campaign changes saved to this workspace." : "Campaign saved to this workspace. You can reopen it later.");
    } catch {
      setNotice("XiAV could not reach the campaign library. Your draft is still on this screen.");
    } finally {
      setSaveBusy(false);
    }
  }

  async function generateVideo() {
    if (videoBusy) return;
    if (!workspaceId) {
      setVideoNotice("Choose the business workspace first.");
      return;
    }
    if (!selectedVideoProduct) {
      setVideoNotice("Choose the exact product whose real photo should be used.");
      return;
    }
    if (!selectedVideoProduct.image_path) {
      setVideoNotice("This product has no owner-uploaded photo. Add its real photo in Inventory before generating a video.");
      return;
    }
    if (!paidVideoConfirmed) {
      setVideoNotice("Confirm the estimated generation cost before creating this video.");
      return;
    }

    setVideoBusy(true);
    setVideoState("idle");
    setVideoJobToken("");
    setVideoUrl("");
    setVideoNotice("Preparing your real product photo and sending the video job…");
    try {
      const response = await fetch("/api/marketing/video", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          productId: selectedVideoProduct.id,
          creativeDirection: creativeDirection.trim().slice(0, 500),
          durationSeconds: videoDurationSeconds,
          confirmPaidGeneration: true,
        }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; jobToken?: string; error?: string; message?: string }
        | null;

      if (!response.ok || !result?.ok || !result.jobToken) {
        setVideoState("failed");
        setVideoNotice(result?.error || "XiAV could not start this video job. Your business records were not changed.");
        return;
      }

      setVideoJobToken(result.jobToken);
      setVideoState("queued");
      setVideoNotice(result.message || "Video production has started. XiAV will show the preview here when it is ready.");
    } catch {
      setVideoState("failed");
      setVideoNotice("XiAV could not reach the video service. No post was published.");
    } finally {
      setVideoBusy(false);
    }
  }

  async function copyDraft() {
    if (!draft) return;
    if (!approved) {
      setNotice("Review the draft and confirm approval before copying it for posting.");
      return;
    }
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setNotice("Draft copied. Review it before posting.");
    } catch {
      setNotice("Copy is unavailable in this browser. Select the draft text and copy it manually.");
    }
  }

  return (
    <section className="marketing-agent-panel" aria-labelledby="marketing-agent-title">
      <div className="marketing-agent-heading">
        <div>
          <p className="eyebrow">MARKETING WORKFORCE · HUMAN REVIEW</p>
          <h2 id="marketing-agent-title">Marketing Agent</h2>
          <p className="muted">
            Turn your real catalogue into platform-specific campaigns. XiAV checks the selected business workspace before writing.
          </p>
        </div>
        <span className="marketing-agent-status">Draft mode</span>
      </div>

      <div className="marketing-agent-safety">
        <strong>Real business facts. Real product media. Your approval.</strong>
        <p>
          XiAV writes the copy, not fake product photos or testimonials. It will not invent offers or stock availability. You review and post the final content yourself.
        </p>
      </div>

      <form className="marketing-agent-form" onSubmit={generateDraft}>
        <label className="marketing-field">
          <span>Business workspace</span>
          <select
            value={workspaceId}
            onChange={(event) => { setWorkspaceId(event.target.value); setProductId(""); setCurrentCampaignId(null); setDraft(""); setApproved(false); setCopied(false); }}
            disabled={busy}
            required
          >
            <option value="">Choose a business workspace</option>
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
            ))}
          </select>
        </label>

        <label className="marketing-field">
          <span>Product to promote</span>
          <select value={productId} onChange={(event) => setProductId(event.target.value)} disabled={busy || !workspaceId}>
            <option value="">Choose a suitable active product automatically</option>
            {workspaceProducts.map((product) => (
              <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
            ))}
          </select>
          {workspaceId && workspaceProducts.length === 0 && (
            <small>No active products are loaded for this workspace. Add a real product first, or request a brand-awareness draft.</small>
          )}
        </label>

        <div className="marketing-field-grid">
          <label className="marketing-field">
            <span>Platform</span>
            <select value={platform} onChange={(event) => setPlatform(event.target.value as (typeof platforms)[number])} disabled={busy}>
              {platforms.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="marketing-field">
            <span>Campaign goal</span>
            <select value={goal} onChange={(event) => setGoal(event.target.value as (typeof goals)[number])} disabled={busy}>
              {goals.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="marketing-field">
            <span>Writing tone</span>
            <select value={tone} onChange={(event) => setTone(event.target.value as (typeof tones)[number])} disabled={busy}>
              {tones.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="marketing-field">
            <span>Language</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value as (typeof languages)[number])} disabled={busy}>
              {languages.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>

        <label className="marketing-field">
          <span>Who are you trying to reach? <small>(optional)</small></span>
          <input
            value={audience}
            onChange={(event) => setAudience(event.target.value)}
            maxLength={120}
            placeholder="e.g. families in Mbale looking for affordable cooking oil"
            disabled={busy}
          />
        </label>

        <label className="marketing-field">
          <span>Campaign details or offer <small>(optional)</small></span>
          <textarea
            value={campaignDetails}
            onChange={(event) => setCampaignDetails(event.target.value)}
            maxLength={240}
            rows={3}
            placeholder="Only include details you can genuinely honour. XiAV will not invent a discount or promise."
            disabled={busy}
          />
        </label>

        <label className="marketing-field">
          <span>Call to action <small>(optional)</small></span>
          <input
            value={callToAction}
            onChange={(event) => setCallToAction(event.target.value)}
            maxLength={80}
            placeholder="e.g. Message us to ask about availability"
            disabled={busy}
          />
        </label>

        <div className="marketing-agent-actions">
          <button className="button button-primary" type="submit" disabled={busy || workspaces.length === 0}>
            {busy ? "Creating campaign…" : draft ? "Regenerate draft" : "Generate marketing draft"}
          </button>
        </div>
      </form>

      <p className="marketing-agent-notice" role="status" aria-live="polite">
        {notice || "Select a workspace and campaign goal to begin."}
      </p>

      {workspaceId && (
        <section className="marketing-campaign-library" aria-label="Saved marketing campaigns">
          <div className="marketing-campaign-library-heading">
            <div>
              <p className="eyebrow">WORKSPACE CAMPAIGN LIBRARY</p>
              <h3>Saved campaigns</h3>
            </div>
            <span className="marketing-agent-status">{savedCampaigns.length} saved</span>
          </div>
          {campaignsLoading ? (
            <p className="marketing-agent-review-note">Loading saved campaigns…</p>
          ) : savedCampaigns.length === 0 ? (
            <p className="marketing-agent-review-note">No saved campaigns yet. Generate a draft and save it here to return to it later.</p>
          ) : (
            <div className="marketing-campaign-list">
              {savedCampaigns.map((campaign) => (
                <article className="marketing-campaign-list-item" key={campaign.id}>
                  <div className="marketing-campaign-list-copy">
                    <strong>{campaign.title}</strong>
                    <span>{campaign.product_name_snapshot || "Brand campaign"} · {campaign.language}</span>
                    <small>Updated {new Date(campaign.updated_at).toLocaleString()}</small>
                  </div>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => openCampaign(campaign)}
                    disabled={busy || saveBusy}
                  >
                    {currentCampaignId === campaign.id ? "Open again" : "Open"}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="marketing-video-studio" aria-labelledby="campaign-series-title">
        <div className="marketing-agent-result-heading">
          <div>
            <p className="eyebrow">CAMPAIGN SERIES PLANNER</p>
            <h3 id="campaign-series-title">Plan a multi-episode campaign</h3>
            <p className="muted">Choose how many episodes and how long each one should be. This creates a plan for review. It does not render video or publish anything.</p>
          </div>
        </div>
        <div className="module-form-grid">
          <label className="marketing-field">
            <span>Episodes</span>
            <input type="number" min="3" max="7" value={seriesEpisodes} onChange={(event) => setSeriesEpisodes(event.target.value)} />
          </label>
          <label className="marketing-field">
            <span>Seconds per episode</span>
            <input type="number" min={XIAV_VIDEO_CONFIG.minDurationSeconds} max={XIAV_VIDEO_CONFIG.maxDurationSeconds} value={seriesDuration} onChange={(event) => setSeriesDuration(event.target.value)} />
          </label>
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => {
            const count = Math.min(7, Math.max(3, Number(seriesEpisodes) || 5));
            const duration = Math.min(XIAV_VIDEO_CONFIG.maxDurationSeconds, Math.max(XIAV_VIDEO_CONFIG.minDurationSeconds, Number(seriesDuration) || 15));
            const titles = [
              "Introduce the business",
              "Show the problem the product solves",
              "Demonstrate the product",
              "Explain the recorded benefits",
              "Present the offer",
              "Invite customers to take action",
              "Remind customers how to enquire",
            ];
            setSeriesPlan(titles.slice(0, count).map((title, index) =>
              "Episode " + (index + 1) + " · " + duration + " seconds\n" + title + "\nUse only real product names, prices and photos from this workspace. Do not invent discounts or testimonials."
            ).join("\n\n"));
          }}
        >
          Prepare campaign plan
        </button>
        {seriesPlan && <textarea className="marketing-campaign-editor" value={seriesPlan} onChange={(event) => setSeriesPlan(event.target.value)} rows={12} />}
      </section>

      <section className="marketing-video-studio" aria-labelledby="marketing-video-title">
        <div className="marketing-agent-result-heading">
          <div>
            <p className="eyebrow">VIDEO CREATION · REAL PRODUCT PHOTO</p>
            <h3 id="marketing-video-title">Create a video preview</h3>
            <p className="muted">XiAV animates the actual product photo stored in this workspace. Only workspace owners, admins and managers can start paid video jobs.</p>
          </div>
          <span className="marketing-agent-status">{videoConnected === false ? "Video provider not connected" : "AI video preview"}</span>
        </div>

        <label className="marketing-field">
          <span>Product photo</span>
          <div className="marketing-video-product-state">
            {selectedVideoProduct
              ? selectedVideoProduct.image_path
                ? "Real product photo found for " + selectedVideoProduct.name + "."
                : selectedVideoProduct.name + " has no uploaded photo yet."
              : "Choose a specific product in the Product to promote field above."}
          </div>
        </label>

        <label className="marketing-field">
          <span>Creative direction <small>(optional)</small></span>
          <textarea
            value={creativeDirection}
            onChange={(event) => setCreativeDirection(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="e.g. A slow cinematic camera move, natural light and a clean setting. Keep the actual product unchanged."
            disabled={videoBusy || videoState === "queued"}
          />
        </label>

        <label className="marketing-field marketing-video-duration-field">
          <span>Video duration: <strong>{videoDurationSeconds} seconds</strong></span>
          <input
            type="range"
            min={XIAV_VIDEO_CONFIG.minDurationSeconds}
            max={XIAV_VIDEO_CONFIG.maxDurationSeconds}
            step={1}
            value={videoDurationSeconds}
            onChange={(event) => {
              setVideoDurationSeconds(Number(event.target.value));
              setPaidVideoConfirmed(false);
            }}
            disabled={videoBusy || videoState === "queued"}
            aria-label="Choose video duration in seconds"
          />
          <span className="marketing-video-duration-scale">
            <span>3 sec</span>
            <span>15 sec</span>
            <span>30 sec</span>
            <span>45 sec</span>
          </span>
          <small>Choose any duration from 3 to 45 seconds. Longer campaign films can be assembled from multiple scenes in the future editor.</small>
        </label>

        <div className="marketing-video-cost-estimate" aria-live="polite">
          <span>Estimated generation cost · {XIAV_VIDEO_CONFIG.model} · {XIAV_VIDEO_CONFIG.resolution}</span>
          <strong>US${estimatedVideoCostUsd.toFixed(2)}</strong>
          <small>Based on US$0.246 per second at the current fal.ai rate. Before taxes, FX conversion or retries.</small>
        </div>

        <label className="marketing-agent-approval">
          <input
            type="checkbox"
            checked={paidVideoConfirmed}
            onChange={(event) => setPaidVideoConfirmed(event.target.checked)}
            disabled={videoBusy || videoState === "queued"}
          />
          <span>I approve generating this {videoDurationSeconds}-second 1080p video at the estimated cost of US${estimatedVideoCostUsd.toFixed(2)}.</span>
        </label>

        <button
          className="button button-primary marketing-agent-approve-button"
          type="button"
          onClick={generateVideo}
          disabled={videoBusy || videoState === "queued" || !workspaceId || !selectedVideoProduct?.image_path || !paidVideoConfirmed || videoConnected === false}
        >
          {videoBusy ? "Starting video…" : videoState === "queued" ? "Generating video…" : videoState === "ready" ? "Generate another video" : "Generate " + videoDurationSeconds + "-second video"}
        </button>

        {videoConnected === false && (
          <p className="inline-notice" role="status">Video rendering is not connected. Add the server-side FAL_KEY in Vercel before generating paid product videos. Duration controls and campaign planning still work.</p>
        )}
        <p className="marketing-agent-notice" role="status" aria-live="polite">
          {videoNotice || "Choose a product with its real photo, confirm the generation cost and create your first video preview."}
        </p>

        {videoState === "queued" && (
          <div className="marketing-video-progress" role="status">
            <span className="marketing-video-spinner" aria-hidden="true" />
            <span>Video production is running. XiAV is checking the job and will display the result here.</span>
          </div>
        )}

        {videoState === "ready" && videoUrl && (
          <div className="marketing-video-preview">
            <video controls playsInline preload="metadata">
              <source src={videoUrl} type="video/mp4" />
              Your browser does not support video playback.
            </video>
            <a href={videoUrl} target="_blank" rel="noreferrer">Open video file</a>
            <p className="marketing-agent-review-note">
              This is an AI-generated video without generated soundtrack, not yet a complete multi-platform campaign. AI motion can change small product details. Compare it with the original photo before approval. It has not been published or saved to a permanent XiAV video library.
            </p>
          </div>
        )}
      </section>

      {draft && (
        <section className="marketing-agent-result" aria-label="Marketing draft for review">
          <div className="marketing-agent-result-heading">
            <div>
              <p className="eyebrow">YOUR DRAFT · NOT PUBLISHED</p>
              <h3>{platform} campaign</h3>
            </div>
          </div>
          <textarea
            className="marketing-campaign-editor"
            value={draft}
            onChange={(event) => { setDraft(event.target.value); setApproved(false); setCopied(false); }}
            maxLength={12000}
            rows={14}
            aria-label="Edit campaign draft"
          />
          <div className="marketing-agent-actions">
            <button
              className="button button-primary"
              type="button"
              onClick={saveCampaign}
              disabled={saveBusy || !draft.trim() || !workspaceId}
            >
              {saveBusy ? "Saving campaign…" : currentCampaignId ? "Save campaign changes" : "Save campaign to library"}
            </button>
            {currentCampaignId && (
              <span className="marketing-campaign-saved-hint">Editing a saved campaign</span>
            )}
          </div>
          <label className="marketing-agent-approval">
            <input
              type="checkbox"
              checked={approved}
              onChange={(event) => { setApproved(event.target.checked); setCopied(false); }}
            />
            <span>I have reviewed the product facts, prices, availability and wording. I approve this draft for manual posting.</span>
          </label>
          <button className="button button-primary marketing-agent-approve-button" type="button" onClick={copyDraft} disabled={!approved}>
            {copied ? "Approved and copied" : approved ? "Approve & copy draft" : "Review draft to unlock copying"}
          </button>
          <p className="marketing-agent-review-note">
            Review every price, availability statement and local-language phrase before posting. Add only real photos or videos of the actual product.
          </p>
        </section>
      )}
    </section>
  );
}
