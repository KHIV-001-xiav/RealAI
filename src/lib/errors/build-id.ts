export type BuildIdEnv = Record<string, string | undefined>;

export function isKnownBuildId(value: string | null | undefined): boolean {
  const id = value?.trim() ?? "";
  return id.length > 0 && id !== "dev" && id !== "unknown";
}

export function resolveBuildId(env: BuildIdEnv, nextBuildId = ""): string {
  const candidates = [
    env.VERCEL_DEPLOYMENT_ID,
    env.NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID,
    env.NEXT_DEPLOYMENT_ID,
    env.VERCEL_GIT_COMMIT_SHA,
    env.NEXT_PUBLIC_XIAV_BUILD_ID,
    nextBuildId,
  ];
  for (const candidate of candidates) {
    const id = candidate?.trim() ?? "";
    if (isKnownBuildId(id)) return id;
  }
  return "";
}

export function shouldReloadForBuild(embeddedId: string, runtimeId: string): boolean {
  if (!isKnownBuildId(embeddedId) || !isKnownBuildId(runtimeId)) return false;
  return embeddedId.trim() !== runtimeId.trim();
}
