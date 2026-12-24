"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PhotoCropper } from "@/components/photo-cropper";
import { PersonAvatar, ShopMark } from "@/components/person-avatar";
import { useI18n } from "@/components/i18n-provider";

export function PhotoUploadField({
  kind,
  name,
  currentUrl,
  folder,
  disabled,
  onSaved,
}: {
  kind: "avatar" | "logo";
  name: string;
  currentUrl: string | null;
  folder: string;
  disabled?: boolean;
  onSaved: (url: string | null) => Promise<{ ok: boolean; message: string }>;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUrl);
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveBlob(blob: Blob) {
    setBusy(true);
    setNotice(t("profile.savingPhoto"));
    setDetail("");
    try {
      const form = new FormData();
      form.append("photo", blob, "photo.jpg");
      form.append("kind", kind);
      if (kind === "logo") form.append("organizationId", folder);
      const response = await fetch("/api/profile/photo", {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const payload = await response.json().catch(() => null) as {
        ok?: boolean;
        url?: string;
        error?: string;
        detail?: string | null;
      } | null;
      if (!response.ok || !payload?.ok || !payload.url) {
        const message = payload?.error || t("profile.photoFailed");
        console.error("XiAV photo upload failed", payload?.detail || message);
        setNotice(t("profile.photoFailed"));
        setDetail(payload?.detail || message);
        return;
      }
      setPreviewUrl(payload.url);
      setFile(null);
      setNotice(t("profile.photoSaved"));
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : t("profile.photoFailed");
      console.error("XiAV photo upload failed", error);
      setNotice(t("profile.photoFailed"));
      setDetail(message);
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (busy || disabled) return;
    setBusy(true);
    setDetail("");
    const result = await onSaved(null);
    setNotice(result.ok ? t("profile.photoSaved") : result.message);
    if (result.ok) {
      setPreviewUrl(null);
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <div className="photo-upload-field">
      <div className="photo-upload-preview">
        {kind === "avatar" ? (
          <PersonAvatar name={name} photoUrl={previewUrl} className="profile-photo-preview" />
        ) : (
          <ShopMark name={name} logoUrl={previewUrl} className="shop-logo-preview" />
        )}
      </div>
      <div className="profile-actions">
        <button className="button button-secondary" type="button" disabled={disabled || busy} onClick={() => cameraRef.current?.click()}>
          {t("profile.takePhoto")}
        </button>
        <button className="button button-secondary" type="button" disabled={disabled || busy} onClick={() => galleryRef.current?.click()}>
          {t("profile.choosePhoto")}
        </button>
        {previewUrl ? (
          <button className="button button-secondary" type="button" disabled={disabled || busy} onClick={() => void removePhoto()}>
            {t("common.remove")}
          </button>
        ) : null}
      </div>
      <input
        ref={cameraRef}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="user"
        onChange={(event) => {
          const next = event.target.files?.[0] ?? null;
          event.target.value = "";
          if (next) setFile(next);
        }}
      />
      <input
        ref={galleryRef}
        className="sr-only"
        type="file"
        accept="image/*"
        onChange={(event) => {
          const next = event.target.files?.[0] ?? null;
          event.target.value = "";
          if (next) setFile(next);
        }}
      />
      {file ? <PhotoCropper file={file} onCancel={() => setFile(null)} onCropped={(blob) => void saveBlob(blob)} /> : null}
      {notice ? <p className="inline-notice" role="status">{notice}</p> : null}
      {detail ? <p className="muted small-note">{detail}</p> : null}
    </div>
  );
}
