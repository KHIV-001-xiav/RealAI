"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { Canvas as ShotstackCanvas, Edit as ShotstackEdit, EditConfig } from "@shotstack/shotstack-studio";
import { createClient } from "@/lib/supabase/client";

type WorkspaceChoice = { id: string; name: string };
type ProductChoice = {
  id: string;
  organization_id: string;
  name: string;
  sku: string;
  image_path: string | null;
};
type ProjectChoice = {
  id: string;
  title: string;
  platform: string;
  aspect_ratio: "9:16" | "16:9" | "1:1";
  duration_seconds: number;
  edit_json: Record<string, unknown>;
  updated_at: string;
};
type Ratio = "9:16" | "16:9" | "1:1";
type MediaAsset = { type?: string; src?: string; [key: string]: unknown };
type EditableClip = { asset?: MediaAsset; start?: number; length?: number; [key: string]: unknown };
type EditableEdit = {
  timeline?: { tracks?: Array<{ clips?: EditableClip[]; [key: string]: unknown }>; [key: string]: unknown };
  [key: string]: unknown;
};

const platforms = ["Instagram", "Facebook", "WhatsApp Status", "TikTok", "YouTube Shorts", "X"] as const;
const ratios: Array<{ value: Ratio; label: string }> = [
  { value: "9:16", label: "Vertical · 9:16" },
  { value: "16:9", label: "Landscape · 16:9" },
  { value: "1:1", label: "Square · 1:1" },
];
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const STORAGE_BUCKET = "marketing-video-assets";

function blankEdit(ratio: Ratio): EditConfig {
  const size = ratio === "9:16"
    ? { width: 1080, height: 1920 }
    : ratio === "1:1"
      ? { width: 1080, height: 1080 }
      : { width: 1920, height: 1080 };

  return {
    timeline: {
      background: "#071426",
      tracks: [{ clips: [] }, { clips: [] }, { clips: [] }],
    },
    output: { format: "mp4", fps: 25, size },
  } as EditConfig;
}

function cleanFileName(name: string): string {
  const base = name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (base || "media-file").slice(-90);
}

function getMediaDuration(file: File, stillImageSeconds: number): Promise<number> {
  if (file.type.startsWith("image/")) return Promise.resolve(stillImageSeconds);

  return new Promise((resolve) => {
    const element = document.createElement(file.type.startsWith("video/") ? "video" : "audio");
    const objectUrl = URL.createObjectURL(file);
    element.preload = "metadata";
    element.onloadedmetadata = () => {
      const duration = Number(element.duration);
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(duration) && duration > 0 ? Math.min(duration, 900) : 5);
    };
    element.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(5);
    };
    element.src = objectUrl;
  });
}

function extractStoredAssetPath(src: string): string | null {
  try {
    const url = new URL(src);
    const marker = "/storage/v1/object/sign/" + STORAGE_BUCKET + "/";
    const index = url.pathname.indexOf(marker);
    if (index < 0) return null;
    return decodeURIComponent(url.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

async function refreshPrivateAssetUrls(value: Record<string, unknown>, supabase: ReturnType<typeof createClient>) {
  const copy = JSON.parse(JSON.stringify(value)) as EditableEdit;
  const tracks = copy.timeline?.tracks ?? [];

  for (const track of tracks) {
    for (const clip of track.clips ?? []) {
      const src = clip.asset?.src;
      if (typeof src !== "string") continue;
      const path = extractStoredAssetPath(src);
      if (!path) continue;

      const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, 60 * 60);
      if (error || !data?.signedUrl) {
        throw new Error("A saved media file could not be opened. It may have been removed from this workspace.");
      }
      clip.asset = { ...clip.asset, src: data.signedUrl };
    }
  }

  return copy as EditConfig;
}

export function VideoEditorStudio({
  workspaces,
  products,
}: {
  workspaces: WorkspaceChoice[];
  products: ProductChoice[];
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);
  const cameraVideoInputRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<ShotstackEdit | null>(null);
  const canvasRef = useRef<ShotstackCanvas | null>(null);
  const timelineRef = useRef<{ dispose(): void } | null>(null);
  const controlsRef = useRef<{ dispose(): void } | null>(null);
  const uiRef = useRef<{ dispose(): void } | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const [workspaceId, setWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0].id : "");
  const [productId, setProductId] = useState("");
  const [platform, setPlatform] = useState<(typeof platforms)[number]>("Instagram");
  const [aspectRatio, setAspectRatio] = useState<Ratio>("9:16");
  const [stillImageSeconds, setStillImageSeconds] = useState(5);
  const [projectTitle, setProjectTitle] = useState("New video project");
  const [overlayText, setOverlayText] = useState("");
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectChoice[]>([]);
  const [editorReady, setEditorReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [revision, setRevision] = useState(0);
  const [projectDirty, setProjectDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [editorError, setEditorError] = useState("");

  const workspaceProducts = useMemo(
    () => products.filter((product) => product.organization_id === workspaceId),
    [products, workspaceId],
  );
  const selectedProduct = workspaceProducts.find((product) => product.id === productId);
  const durationSeconds = editRef.current?.totalDuration ?? 0;

  useEffect(() => {
    let disposed = false;
    const loadEditor = async () => {
      try {
        const { Edit, Canvas, Timeline, UIController, Controls } = await import("@shotstack/shotstack-studio");
        const edit = new Edit(blankEdit(aspectRatio));
        const canvas = new Canvas(edit);
        const ui = UIController.create(edit, canvas);
        editRef.current = edit;
        canvasRef.current = canvas;
        uiRef.current = ui;

        await canvas.load();
        await edit.load();
        if (disposed) return;

        const root = rootRef.current;
        const timelineElement = root?.querySelector<HTMLElement>("[data-xiav-shotstack-timeline]");
        if (!root || !timelineElement) throw new Error("The editor workspace could not be prepared.");

        const timeline = new Timeline(edit, timelineElement);
        timelineRef.current = timeline;
        await timeline.load();

        const controls = new Controls(edit);
        controlsRef.current = controls;
        await controls.load();

        const unsubscribeEditChanged = edit.events.on("edit:changed", () => {
          setRevision((value) => value + 1);
          setProjectDirty(true);
        });
        unsubscribeRef.current = unsubscribeEditChanged;
        setEditorReady(true);
        setEditorError("");
        setNotice("Editor ready. Upload your own footage or add the selected product photo to begin.");
      } catch (error) {
        setEditorError(error instanceof Error ? error.message : "XiAV could not start the video editor.");
      }
    };

    void loadEditor();
    return () => {
      disposed = true;
      unsubscribeRef.current?.();
      timelineRef.current?.dispose();
      controlsRef.current?.dispose();
      uiRef.current?.dispose();
      canvasRef.current?.dispose();
      editRef.current = null;
    };
    // The Studio runtime is initialized once for this page session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!workspaceId) {
      setProjects([]);
      setCurrentProjectId(null);
      return;
    }

    let cancelled = false;
    setLoadingProjects(true);
    fetch("/api/marketing/video-projects?workspaceId=" + encodeURIComponent(workspaceId), {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as
          | { ok?: boolean; projects?: ProjectChoice[]; error?: string }
          | null;
        if (!response.ok || !result?.ok) throw new Error(result?.error || "Saved projects could not be loaded.");
        if (!cancelled) setProjects(Array.isArray(result.projects) ? result.projects : []);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setProjects([]);
          setNotice(error instanceof Error ? error.message : "Saved projects could not be loaded.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProjects(false);
      });

    return () => { cancelled = true; };
  }, [workspaceId]);

  async function updateAspectRatio(value: Ratio) {
    setAspectRatio(value);
    const edit = editRef.current;
    if (!edit) return;
    await edit.setOutputAspectRatio(value);
    setRevision((current) => current + 1);
    setNotice("Output format changed to " + value + ".");
  }

  async function addMediaFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length || uploading) return;
    if (!workspaceId) {
      setNotice("Choose the business workspace before adding media.");
      return;
    }

    const allowed = new Set([
      "image/jpeg", "image/png", "image/webp",
      "video/mp4", "video/webm", "video/quicktime",
      "audio/mpeg", "audio/mp4", "audio/wav", "audio/webm",
    ]);
    const invalid = files.find((file) => !allowed.has(file.type));
    if (invalid) {
      setNotice("This file type is not supported: " + invalid.name + ". Use MP4, WebM, JPG, PNG, WebP, MP3, M4A or WAV.");
      return;
    }
    const tooLarge = files.find((file) => file.size > MAX_UPLOAD_BYTES);
    if (tooLarge) {
      setNotice(tooLarge.name + " is larger than 50 MB. Compress it or choose a shorter clip.");
      return;
    }

    const edit = editRef.current;
    if (!edit) {
      setNotice("The editor is still loading. Try again when it is ready.");
      return;
    }

    const supabase = createClient();
    setUploading(true);
    setNotice("Uploading your media privately to this business workspace…");
    try {
      for (const file of files) {
        const path = workspaceId + "/" + crypto.randomUUID() + "/" + cleanFileName(file.name);
        const { error: uploadError } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, {
          contentType: file.type,
          cacheControl: "3600",
          upsert: false,
        });
        if (uploadError) throw new Error(uploadError.message || "A media file could not be uploaded.");

        const { data: signed, error: signedError } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, 60 * 60);
        if (signedError || !signed?.signedUrl) throw new Error("XiAV uploaded the file but could not prepare it for editing.");

        const assetType = file.type.startsWith("image/")
          ? "image"
          : file.type.startsWith("video/")
            ? "video"
            : "audio";
        const length = await getMediaDuration(file, stillImageSeconds);
        const trackIndex = assetType === "audio" ? 2 : 1;
        const start = assetType === "audio" ? 0 : visualTrackEnd(edit);

        await edit.addClip(trackIndex, {
          asset: { type: assetType, src: signed.signedUrl },
          start,
          length,
        } as Parameters<ShotstackEdit["addClip"]>[1]);
      }
      setRevision((value) => value + 1);
      setNotice(files.length + " media file(s) added to your private video timeline.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "XiAV could not add your media.");
    } finally {
      setUploading(false);
    }
  }

  function visualTrackEnd(edit: ShotstackEdit): number {
    const track = edit.getTrack(1) as unknown as { clips?: Array<{ start?: number; length?: number }> } | undefined;
    return (track?.clips ?? []).reduce((end, clip) => Math.max(end, Number(clip.start ?? 0) + Number(clip.length ?? 0)), 0);
  }

  function openMediaPicker() {
    mediaInputRef.current?.click();
  }

  function openCameraPhoto() {
    cameraPhotoInputRef.current?.click();
  }

  function openCameraVideo() {
    cameraVideoInputRef.current?.click();
  }

  async function addSelectedProductPhoto() {
    if (!workspaceId || !selectedProduct?.image_path) {
      setNotice("Choose a product that has an owner-uploaded photo.");
      return;
    }
    const edit = editRef.current;
    if (!edit) return;

    const supabase = createClient();
    const { data } = supabase.storage.from("product-images").getPublicUrl(selectedProduct.image_path);
    if (!data.publicUrl.startsWith("https://")) {
      setNotice("The product photo could not be loaded.");
      return;
    }
    try {
      await edit.addClip(1, {
        asset: { type: "image", src: data.publicUrl },
        start: visualTrackEnd(edit),
        length: stillImageSeconds,
      } as Parameters<ShotstackEdit["addClip"]>[1]);
      setRevision((value) => value + 1);
      setNotice("The real photo for " + selectedProduct.name + " has been added to the video timeline.");
    } catch {
      setNotice("XiAV could not add this product photo.");
    }
  }

  async function addTextOverlay() {
    const edit = editRef.current;
    const text = overlayText.trim().slice(0, 100);
    if (!edit || !text) {
      setNotice("Enter the text you want to place over the video.");
      return;
    }

    try {
      await edit.addClip(0, {
        asset: {
          type: "rich-text",
          text,
          font: { family: "Work Sans", size: 68, weight: "600", color: "#FFFFFF", opacity: 1 },
          align: { horizontal: "center", vertical: "middle" },
        },
        start: 0,
        length: Math.max(4, Math.min(8, edit.totalDuration || 5)),
        width: 900,
        height: 220,
        offset: { x: 0, y: 0.18 },
      } as Parameters<ShotstackEdit["addClip"]>[1]);
      setOverlayText("");
      setRevision((value) => value + 1);
      setNotice("Text overlay added. Select it in the timeline to adjust its timing and position.");
    } catch {
      setNotice("XiAV could not add the text overlay.");
    }
  }

  async function saveProject() {
    const edit = editRef.current;
    if (!edit || !workspaceId || saving) return;
    const snapshot = JSON.parse(JSON.stringify(edit.getEdit())) as Record<string, unknown>;
    setSaving(true);
    setNotice("Saving the video timeline to this workspace…");
    try {
      const response = await fetch("/api/marketing/video-projects", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: currentProjectId,
          workspaceId,
          title: projectTitle.trim().slice(0, 120) || "Untitled video",
          platform,
          aspectRatio,
          durationSeconds: Math.ceil(edit.totalDuration),
          editJson: snapshot,
        }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; project?: ProjectChoice; saved?: "created" | "updated"; error?: string }
        | null;
      if (!response.ok || !result?.ok || !result.project) {
        setNotice(result?.error || "The video project could not be saved.");
        return;
      }
      setCurrentProjectId(result.project.id);
      setProjectDirty(false);
      setProjects((previous) =>
        [result.project!, ...previous.filter((item) => item.id !== result.project!.id)]
          .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
          .slice(0, 30),
      );
      setNotice(result.saved === "updated" ? "Video project changes saved." : "Video project saved. You can reopen it from this workspace.");
    } catch {
      setNotice("XiAV could not reach the project library. Your current edit is still open.");
    } finally {
      setSaving(false);
    }
  }

  async function openProject(project: ProjectChoice) {
    if (projectDirty && !window.confirm("Discard the unsaved edits and open another video project?")) return;
    const edit = editRef.current;
    if (!edit || !workspaceId) return;
    setNotice("Opening the saved timeline and refreshing its private media links…");
    try {
      const refreshed = await refreshPrivateAssetUrls(project.edit_json, createClient());
      await edit.loadEdit(refreshed);
      setCurrentProjectId(project.id);
      setProjectDirty(false);
      setProjectTitle(project.title);
      setPlatform(project.platform as (typeof platforms)[number]);
      setAspectRatio(project.aspect_ratio);
      setRevision((value) => value + 1);
      setNotice("Project opened. Continue editing, then save your changes.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The saved video project could not be opened.");
    }
  }

  async function startNewProject() {
    const edit = editRef.current;
    if (!edit || !editorReady) return;
    if (projectDirty && !window.confirm("Discard the unsaved video edits and start a new project?")) return;
    try {
      await edit.loadEdit(blankEdit(aspectRatio));
      setProjectDirty(false);
      setCurrentProjectId(null);
      setProjectTitle("New video project");
      setRevision((value) => value + 1);
      setNotice("New empty timeline ready.");
    } catch {
      setNotice("XiAV could not reset the editor.");
    }
  }

  async function exportVideo() {
    const edit = editRef.current;
    const canvas = canvasRef.current;
    if (!edit || !canvas || exporting) return;
    if (edit.totalDuration <= 0) {
      setNotice("Add at least one clip before exporting.");
      return;
    }
    setExporting(true);
    setNotice("Preparing a local MP4 export in this browser. Keep XiAV open while it renders…");
    try {
      const { VideoExporter } = await import("@shotstack/shotstack-studio");
      await edit.setOutputFormat("mp4");
      const exporter = new VideoExporter(edit, canvas);
      const fileName = cleanFileName(projectTitle || "xiav-video").replace(/\.[^.]+$/, "") + ".mp4";
      await exporter.export(fileName, 25);
      setNotice("The browser export has finished. Check your device's Downloads folder.");
    } catch (error) {
      setNotice(error instanceof Error ? "Export failed: " + error.message : "The browser could not export this video. Try a shorter project or a desktop browser.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="marketing-video-editor" aria-labelledby="marketing-video-editor-title" ref={rootRef}>
      <div className="marketing-video-editor-heading">
        <div>
          <p className="eyebrow">XIAV VIDEO STUDIO · EDIT INSIDE YOUR WORKSPACE</p>
          <h3 id="marketing-video-editor-title">Video editor</h3>
          <p className="muted">
            Bring scenes, product photos, voice recordings and music together on one editable timeline.
          </p>
        </div>
        <span className="marketing-agent-status">{editorReady ? "Editor ready" : "Loading editor"}</span>
      </div>

      <div className="marketing-series-note">
        <strong>Your media stays inside the selected business workspace.</strong>
        <p>
          Uploads go into private XiAV storage. Browser export creates an MP4 locally and does not use cloud-rendering credits. Keep the app open during export.
        </p>
      </div>

      <div className="marketing-video-editor-settings">
        <label className="marketing-field">
          <span>Business workspace</span>
          <select
            value={workspaceId}
            onChange={async (event) => {
              const nextWorkspaceId = event.target.value;
              if (nextWorkspaceId === workspaceId) return;
              if (projectDirty && !window.confirm("You have unsaved video edits. Switch business workspaces and discard them? Choose Cancel to save your project first.")) return;
              const edit = editRef.current;
              if (edit) {
                try {
                  await edit.loadEdit(blankEdit(aspectRatio));
                } catch {
                  setNotice("XiAV could not clear the current timeline. Your workspace has not been changed.");
                  return;
                }
              }
              setProjectDirty(false);
              setWorkspaceId(nextWorkspaceId);
              setProductId("");
              setCurrentProjectId(null);
              setProjectTitle("New video project");
            }}
            disabled={saving || exporting || uploading}
          >
            <option value="">Choose a business workspace</option>
            {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </select>
        </label>
        <label className="marketing-field">
          <span>Project name</span>
          <input value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} maxLength={120} disabled={!workspaceId || saving} />
        </label>
        <label className="marketing-field">
          <span>Publishing platform</span>
          <select value={platform} onChange={(event) => { setPlatform(event.target.value as (typeof platforms)[number]); setProjectDirty(true); }} disabled={!workspaceId || saving}>
            {platforms.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="marketing-field">
          <span>Video format</span>
          <select value={aspectRatio} onChange={(event) => void updateAspectRatio(event.target.value as Ratio)} disabled={!editorReady || saving || exporting}>
            {ratios.map((ratio) => <option key={ratio.value} value={ratio.value}>{ratio.label}</option>)}
          </select>
        </label>
      </div>

      <div className="marketing-video-editor-tools">
        <div className="marketing-video-editor-import">
          <div className="marketing-video-editor-import-heading">
            <span>Add your media</span>
            <small>Photos, video clips, narration and music · up to 50 MB each.</small>
          </div>
          <input
            ref={mediaInputRef}
            className="marketing-video-editor-hidden-input"
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/mp4,audio/wav,audio/webm"
            multiple
            onChange={addMediaFiles}
            disabled={!workspaceId || !editorReady || uploading || exporting}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={cameraPhotoInputRef}
            className="marketing-video-editor-hidden-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={addMediaFiles}
            disabled={!workspaceId || !editorReady || uploading || exporting}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={cameraVideoInputRef}
            className="marketing-video-editor-hidden-input"
            type="file"
            accept="video/*"
            capture="environment"
            onChange={addMediaFiles}
            disabled={!workspaceId || !editorReady || uploading || exporting}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div className="marketing-video-editor-import-actions">
            <button className="button button-secondary" type="button" onClick={openMediaPicker} disabled={!workspaceId || !editorReady || uploading || exporting}>
              Choose files
            </button>
            <button className="button button-secondary" type="button" onClick={openCameraPhoto} disabled={!workspaceId || !editorReady || uploading || exporting}>
              Take photo
            </button>
            <button className="button button-secondary" type="button" onClick={openCameraVideo} disabled={!workspaceId || !editorReady || uploading || exporting}>
              Record video
            </button>
          </div>
        </div>
        <label className="marketing-field marketing-video-editor-still-duration">
          <span>Still-photo duration (seconds)</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            step={1}
            value={stillImageSeconds}
            onChange={(event) => {
              const nextValue = Number(event.target.value);
              if (Number.isInteger(nextValue) && nextValue >= 1 && nextValue <= 60) setStillImageSeconds(nextValue);
            }}
            disabled={!editorReady || saving || exporting || uploading}
          />
          <small>Choose how long each uploaded photo stays on screen. You can trim it later on the timeline.</small>
        </label>
        <div className="marketing-video-editor-product">
          <label className="marketing-field">
            <span>Add product photo</span>
            <select value={productId} onChange={(event) => setProductId(event.target.value)} disabled={!workspaceId || !editorReady}>
              <option value="">Choose a product with a real photo</option>
              {workspaceProducts.filter((product) => product.image_path).map((product) => (
                <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
              ))}
            </select>
          </label>
          <button className="button button-secondary" type="button" onClick={addSelectedProductPhoto} disabled={!selectedProduct?.image_path || !editorReady || exporting}>
            Add photo to timeline
          </button>
        </div>
        <div className="marketing-video-editor-text">
          <label className="marketing-field">
            <span>Add text overlay</span>
            <input
              value={overlayText}
              onChange={(event) => setOverlayText(event.target.value)}
              maxLength={100}
              placeholder="e.g. Fresh stock available today"
              disabled={!editorReady || exporting}
            />
          </label>
          <button className="button button-secondary" type="button" onClick={addTextOverlay} disabled={!overlayText.trim() || !editorReady || exporting}>
            Add text
          </button>
        </div>
      </div>

      <div className="marketing-video-editor-workspace">
        <div className="marketing-video-editor-canvas" data-shotstack-studio>
          {!editorReady && !editorError && <p className="marketing-video-editor-loading">Loading the XiAV editing canvas…</p>}
          {editorError && <p className="marketing-video-editor-loading" role="alert">{editorError}</p>}
        </div>
        <div className="marketing-video-editor-timeline" data-xiav-shotstack-timeline />
      </div>

      <div className="marketing-video-editor-footer">
        <div className="marketing-video-editor-summary">
          <span>{Math.ceil(durationSeconds)} sec total</span>
          <span>{aspectRatio} format</span>
          <span>{projectDirty ? "Unsaved changes" : "All changes saved"}</span>
        </div>
        <div className="marketing-video-editor-actions">
          <button className="button button-secondary" type="button" onClick={startNewProject} disabled={!editorReady || saving || exporting || uploading}>
            New project
          </button>
          <button className="button button-secondary" type="button" onClick={saveProject} disabled={!editorReady || !workspaceId || saving || exporting || uploading}>
            {saving ? "Saving…" : currentProjectId ? "Save changes" : "Save project"}
          </button>
          <button className="button button-primary" type="button" onClick={exportVideo} disabled={!editorReady || exporting || saving || uploading || durationSeconds <= 0}>
            {exporting ? "Exporting MP4…" : "Export MP4"}
          </button>
        </div>
      </div>

      {workspaceId && (
        <div className="marketing-video-project-library">
          <div className="marketing-campaign-library-heading">
            <div>
              <p className="eyebrow">WORKSPACE VIDEO LIBRARY</p>
              <h3>Saved video projects</h3>
            </div>
            <span className="marketing-agent-status">{projects.length} saved</span>
          </div>
          {loadingProjects ? (
            <p className="marketing-agent-review-note">Loading saved projects…</p>
          ) : projects.length === 0 ? (
            <p className="marketing-agent-review-note">No saved video projects yet. Add media, edit the timeline and save your first project.</p>
          ) : (
            <div className="marketing-campaign-list">
              {projects.map((project) => (
                <article className="marketing-campaign-list-item" key={project.id}>
                  <div className="marketing-campaign-list-copy">
                    <strong>{project.title}</strong>
                    <span>{project.platform} · {project.aspect_ratio} · {project.duration_seconds}s</span>
                    <small>Updated {new Date(project.updated_at).toLocaleString()}</small>
                  </div>
                  <button className="button button-secondary" type="button" onClick={() => void openProject(project)} disabled={!editorReady || saving || exporting}>
                    {project.id === currentProjectId ? "Open again" : "Open"}
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="marketing-agent-notice" role="status" aria-live="polite">
        {uploading ? "Uploading media…" : exporting ? "Rendering your MP4 in the browser…" : notice || "Choose a workspace to start editing."}
      </p>
    </section>
  );
}
