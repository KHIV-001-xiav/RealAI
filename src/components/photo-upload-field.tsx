"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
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
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const bucket = kind === "avatar" ? "avatars" : "shop-logos";

  async function saveBlob(blob: Blob) {
    setBusy(true);
    setNotice("");
    try {
      const supabase = createClient();
      const path = folder + "/" + crypto.randomUUID() + ".jpg";
      const { error } = await supabase.storage.from(bucket).upload(path, blob, {
        contentType: "image/jpeg",
        upsert: false,
      });
      if (error) {
        setNotice(t("profile.photoFailed"));
        return;
      }
      const publicUrl = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
      const result = await onSaved(publicUrl);
      setNotice(result.message);
      if (result.ok) setFile(null);
    } catch {
      setNotice(t("profile.photoFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (busy || disabled) return;
    setBusy(true);
    const result = await onSaved(null);
    setNotice(result.message);
    setBusy(false);
  }

  return (
    <div className="photo-upload-field">
      <div className="photo-upload-preview">
        {kind === "avatar" ? (
          <PersonAvatar name={name} photoUrl={currentUrl} className="profile-photo-preview" />
        ) : (
          <ShopMark name={name} logoUrl={currentUrl} className="shop-logo-preview" />
        )}
      </div>
      <div className="profile-actions">
        <button className="button button-secondary" type="button" disabled={disabled || busy} onClick={() => cameraRef.current?.click()}>
          {t("profile.takePhoto")}
        </button>
        <button className="button button-secondary" type="button" disabled={disabled || busy} onClick={() => galleryRef.current?.click()}>
          {t("profile.choosePhoto")}
        </button>
        {currentUrl ? (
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
    </div>
  );
}
