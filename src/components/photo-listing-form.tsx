"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { preparePhotoListing } from "@/app/dashboard/loop-actions";
import { whatsappClickToChat } from "@/lib/whatsapp";

type Workspace = { id: string; name: string };

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function PhotoListingForm({ workspaces }: { workspaces: Workspace[] }) {
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [caption, setCaption] = useState("");
  const [shareUrl, setShareUrl] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("photo") as HTMLInputElement | null;
    const file = fileInput?.files?.[0];
    if (!workspaceId) {
      setNotice("Choose your business first.");
      return;
    }
    if (!file) {
      setNotice("Take or choose a photo of the product.");
      return;
    }
    setBusy(true);
    setNotice("Preparing the listing…");
    try {
      const supabase = createClient();
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const imagePath = workspaceId + "/" + crypto.randomUUID() + "." + extension;
      const imageHash = await sha256Hex(file);
      const { error: uploadError } = await supabase.storage.from("product-images").upload(imagePath, file, {
        contentType: file.type || "image/jpeg",
        upsert: false,
      });
      if (uploadError) {
        setNotice("XiAV could not upload that photo. Try a smaller picture.");
        return;
      }
      const result = await preparePhotoListing({
        organizationId: workspaceId,
        instruction,
        imagePath,
        imageHash,
      });
      setNotice(result.message);
      setCaption(result.adCaption ?? "");
      setShareUrl(result.shareUrl ?? "");
    } catch {
      setNotice("XiAV could not prepare that listing.");
    } finally {
      setBusy(false);
    }
  }

  const whatsappShare = caption && shareUrl
    ? "https://wa.me/?text=" + encodeURIComponent(caption)
    : null;

  return (
    <section className="loop-card" id="sell">
      <p className="eyebrow">PHOTO TO SHOP</p>
      <h2>Post a product from a photo</h2>
      <p className="muted">Take a picture, say the price, then tap OK, post it in Waiting for your OK.</p>
      <form className="loop-form" onSubmit={onSubmit}>
        {workspaces.length > 1 && (
          <label className="field">
            <span>Business</span>
            <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)}>
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Product photo</span>
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required />
        </label>
        <label className="field">
          <span>What should XiAV do?</span>
          <input
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="post these shoes at 45,000"
            required
          />
        </label>
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? "Working…" : "Prepare listing"}
        </button>
      </form>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {caption && (
        <div className="loop-share">
          <p>{caption}</p>
          {shareUrl && <p className="muted">Shop link: {shareUrl}</p>}
          {whatsappShare && (
            <a className="button button-secondary" href={whatsappShare} target="_blank" rel="noreferrer">
              Share advert on WhatsApp
            </a>
          )}
        </div>
      )}
    </section>
  );
}
