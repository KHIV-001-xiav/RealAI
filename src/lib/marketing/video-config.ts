export const XIAV_VIDEO_CONFIG = {
  endpoint: "kling/v4.5-preview/image-to-video",
  model: "Kling 4.5 Preview",
  resolution: "1080p",
  minDurationSeconds: 3,
  maxDurationSeconds: 45,
  defaultDurationSeconds: 15,
  estimatedCostUsdPerSecond: 0.246,
  audioIncluded: false,
} as const;

export function estimateXiAVVideoCostUsd(durationSeconds: number): number {
  return Number((durationSeconds * XIAV_VIDEO_CONFIG.estimatedCostUsdPerSecond).toFixed(2));
}
