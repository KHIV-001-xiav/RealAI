"use client";

import { useEffect, useState, type FormEvent } from "react";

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
  const [language, setLanguage] = useState<(typeof languages)[number]>("English");
  const [audience, setAudience] = useState("");
  const [callToAction, setCallToAction] = useState("");
  const [campaignDetails, setCampaignDetails] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [approved, setApproved] = useState(false);
  const [creativeDirection, setCreativeDirection] = useState("");
  const [paidVideoConfirmed, setPaidVideoConfirmed] = useState(false);
  const [videoState, setVideoState] = useState<VideoState>("idle");
  const [videoJobToken, setVideoJobToken] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoNotice, setVideoNotice] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);

  const workspaceProducts = products.filter((product) => product.organization_id === workspaceId);
  const selectedVideoProduct = workspaceProducts.find((product) => product.id === productId);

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
        body: JSON.stringify({ message: prompt, workspaceId }),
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
            onChange={(event) => { setWorkspaceId(event.target.value); setProductId(""); }}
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

      <section className="marketing-video-studio" aria-labelledby="marketing-video-title">
        <div className="marketing-agent-result-heading">
          <div>
            <p className="eyebrow">VIDEO CREATION · REAL PRODUCT PHOTO</p>
            <h3 id="marketing-video-title">Create a video preview</h3>
            <p className="muted">XiAV animates the actual product photo stored in this workspace. Only workspace owners, admins and managers can start paid video jobs.</p>
          </div>
          <span className="marketing-agent-status">AI video preview</span>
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

        <label className="marketing-agent-approval">
          <input
            type="checkbox"
            checked={paidVideoConfirmed}
            onChange={(event) => setPaidVideoConfirmed(event.target.checked)}
            disabled={videoBusy || videoState === "queued"}
          />
          <span>I approve one five-second AI video generation. The current estimated model cost is about US$0.42, before any taxes or currency conversion.</span>
        </label>

        <button
          className="button button-primary marketing-agent-approve-button"
          type="button"
          onClick={generateVideo}
          disabled={videoBusy || videoState === "queued" || !workspaceId || !selectedVideoProduct?.image_path || !paidVideoConfirmed}
        >
          {videoBusy ? "Starting video…" : videoState === "queued" ? "Generating video…" : videoState === "ready" ? "Generate another preview" : "Generate 5-second video"}
        </button>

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
              This is a silent five-second AI preview, not a finished multi-platform campaign. AI motion can change small product details. Compare the video with the original photo before approval. It has not been published or saved to a permanent XiAV campaign library.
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
          <pre>{draft}</pre>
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
