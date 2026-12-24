"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  compressImageToSquare,
  compressPhotoAsIs,
  decodePhotoFile,
  type CropState,
  type DecodedPhoto,
} from "@/lib/profile/crop-image";
import { useI18n } from "@/components/i18n-provider";

const VIEW = 280;

export function PhotoCropper({
  file,
  onCancel,
  onCropped,
}: {
  file: File;
  onCancel: () => void;
  onCropped: (blob: Blob) => void;
}) {
  const { t } = useI18n();
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);
  const [loadError, setLoadError] = useState("");
  const [crop, setCrop] = useState<CropState>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let alive = true;
    setPhoto(null);
    setLoadError("");
    void decodePhotoFile(file)
      .then((decoded) => {
        if (alive) setPhoto(decoded);
        else decoded.close();
      })
      .catch((error: unknown) => {
        console.error("XiAV could not read that photo", error);
        if (alive) setLoadError(t("profile.photoReadFailed"));
      });
    return () => {
      alive = false;
    };
  }, [file, t]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: crop.offsetX, oy: crop.offsetY };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    setCrop((current) => ({
      ...current,
      offsetX: drag.current!.ox + (event.clientX - drag.current!.x),
      offsetY: drag.current!.oy + (event.clientY - drag.current!.y),
    }));
  }

  function onPointerUp() {
    drag.current = null;
  }

  async function saveCrop() {
    if (!photo || busy) return;
    setBusy(true);
    try {
      const blob = await compressImageToSquare(photo.source as CanvasImageSource & { width: number; height: number }, crop, VIEW, 512);
      onCropped(blob);
    } catch (error) {
      console.error("XiAV could not crop that photo", error);
      setLoadError(t("profile.photoReadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function useAsIs() {
    if (!photo || busy) return;
    setBusy(true);
    try {
      onCropped(await compressPhotoAsIs(photo));
    } catch (error) {
      console.error("XiAV could not prepare that photo", error);
      setLoadError(t("profile.photoReadFailed"));
    } finally {
      setBusy(false);
    }
  }

  const scale = photo
    ? Math.max(VIEW / photo.width, VIEW / photo.height) * crop.zoom
    : 1;

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="photo-sheet-root">
      <button className="photo-sheet-backdrop" type="button" aria-label={t("common.close")} onClick={onCancel} />
      <div className="photo-sheet" role="dialog" aria-modal="true" aria-labelledby="photo-crop-title">
        <div className="language-sheet-handle" aria-hidden="true" />
        <h2 id="photo-crop-title">{t("profile.crop")}</h2>
        {loadError ? <p className="inline-notice error-notice" role="alert">{loadError}</p> : null}
        <div
          className="photo-crop-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {photo ? (
            <img
              src={photo.previewUrl}
              alt=""
              draggable={false}
              style={{
                width: photo.width * scale,
                height: photo.height * scale,
                transform: `translate(calc(-50% + ${crop.offsetX}px), calc(-50% + ${crop.offsetY}px))`,
              }}
            />
          ) : (
            <p className="muted photo-crop-loading">{t("common.loading")}</p>
          )}
          <span className="photo-crop-circle" aria-hidden="true" />
        </div>
        <label className="field">
          <span>{t("profile.zoom")}</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={crop.zoom}
            onChange={(event) => setCrop((current) => ({ ...current, zoom: Number(event.target.value) }))}
          />
        </label>
        <div className="profile-actions">
          <button className="button button-secondary" type="button" onClick={onCancel}>{t("common.cancel")}</button>
          <button className="button button-secondary" type="button" disabled={!photo || busy} onClick={() => void useAsIs()}>
            {t("profile.usePhotoAsIs")}
          </button>
          <button className="button button-primary" type="button" disabled={!photo || busy} onClick={() => void saveCrop()}>
            {busy ? t("common.saving") : t("profile.savePhoto")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
