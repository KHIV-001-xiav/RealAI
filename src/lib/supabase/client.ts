import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

export function createClient() {
  const config = getSupabasePublicConfig();

  if (!config) {
    throw new Error("Supabase is not configured. Add the project URL and publishable key.");
  }

  return createBrowserClient(config.url, config.publishableKey);
}
