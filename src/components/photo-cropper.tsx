"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { compressImageToSquare, loadHtmlImage, type CropState } from "@/lib/profile/crop-image";
import { useI18n } from "@/components/i18n-provider";

const VIEW = 240;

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
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadHtmlImage(file).then((loaded) => {
      if (alive) setImage(loaded);
    });
    return () => {
      alive = false;
    };
  }, [file]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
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

  async function save() {
    if (!image || busy) return;
    setBusy(true);
    try {
      const blob = await compressImageToSquare(image, crop, VIEW, 512);
      onCropped(blob);
    } finally {
      setBusy(false);
    }
  }

  const scale = image
    ? Math.max(VIEW / image.width, VIEW / image.height) * crop.zoom
    : 1;

  return (
    <div className="photo-cropper glass-card" role="dialog" aria-labelledby="photo-crop-title">
      <h3 id="photo-crop-title">{t("profile.crop")}</h3>
      <div
        className="photo-crop-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {image ? (
          <img
            src={image.src}
            alt=""
            draggable={false}
            style={{
              width: image.width * scale,
              height: image.height * scale,
              transform: `translate(calc(-50% + ${crop.offsetX}px), calc(-50% + ${crop.offsetY}px))`,
            }}
          />
        ) : null}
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
        <button className="button button-primary" type="button" disabled={!image || busy} onClick={() => void save()}>
          {busy ? t("common.saving") : t("profile.savePhoto")}
        </button>
      </div>
    </div>
  );
}
