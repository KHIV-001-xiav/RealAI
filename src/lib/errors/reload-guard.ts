export const ERROR_RETRY_KEY = "xiav_error_retry";
export const BUILD_ID_KEY = "xiav_build_id";

export type GuardStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function errorText(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return [error.name, error.message].filter(Boolean).join(" ");
  if (typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message ?? "");
  }
  return String(error);
}

export function isDeploymentSkewError(error: unknown): boolean {
  const text = errorText(error).toLowerCase();
  return (
    text.includes("chunkloaderror") ||
    text.includes("loading chunk") ||
    text.includes("failed to fetch dynamically imported module") ||
    text.includes("failed to find server action") ||
    text.includes("failed to load chunk") ||
    text.includes("new deployment")
  );
}

export function takeRetryAttempt(storage: GuardStorage, key = ERROR_RETRY_KEY): boolean {
  try {
    if (storage.getItem(key) === "1") return false;
    storage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

export function clearRetryAttempt(storage: GuardStorage, key = ERROR_RETRY_KEY): void {
  try {
    storage.removeItem(key);
  } catch {
    // Private mode can block storage. The retry screen still works.
  }
}

export function rememberBuildId(storage: GuardStorage, buildId: string, key = BUILD_ID_KEY): "same" | "first" | "changed" {
  try {
    const previous = storage.getItem(key);
    if (!previous) {
      storage.setItem(key, buildId);
      return "first";
    }
    if (previous === buildId) return "same";
    storage.setItem(key, buildId);
    return "changed";
  } catch {
    return "same";
  }
}
