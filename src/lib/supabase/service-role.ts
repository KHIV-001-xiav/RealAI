import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/supabase/env";

/**
 * Server-only Supabase client for trusted server workflows.
 * Never import this module from a Client Component or expose its key to a browser.
 */
export function createServiceRoleClient(headers: Record<string, string> = {}) {
  const { url } = getSupabasePublicConfig();
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim();

  if (!secret) {
    throw new Error(
      "XiAV server database access is not configured. Add SUPABASE_SERVICE_ROLE_KEY as a server-only environment variable.",
    );
  }

  return createSupabaseClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers },
  });
}
