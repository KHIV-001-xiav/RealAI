import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function requireSpeechUser(): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, status: 503, error: "XiAV is not connected yet. Please try again later." };
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (error || typeof userId !== "string") {
      return { ok: false, status: 401, error: "Please sign in again." };
    }
    return { ok: true, userId };
  } catch {
    return { ok: false, status: 401, error: "Please sign in again." };
  }
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
