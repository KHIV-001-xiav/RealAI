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

export type FalVideoQueueInput = {
  start_image_url: string;
  prompt: string;
  duration: number;
  resolution: typeof XIAV_VIDEO_CONFIG.resolution;
  enable_safety_checker: true;
};

/**
 * fal's queue HTTP API expects model fields at the top level.
 * The official JS client wraps the same fields in `input`, but a raw
 * POST to https://queue.fal.run/{model} must send the schema itself.
 * @see https://fal.ai/docs/api-reference/inference-api/queue/submit
 * @see https://fal.ai/models/kling/v4.5-preview/image-to-video/api
 */
export function buildFalVideoQueueBody(input: {
  imageUrl: string;
  prompt: string;
  durationSeconds: number;
}): FalVideoQueueInput {
  return {
    start_image_url: input.imageUrl,
    prompt: input.prompt,
    duration: input.durationSeconds,
    resolution: XIAV_VIDEO_CONFIG.resolution,
    enable_safety_checker: true,
  };
}
