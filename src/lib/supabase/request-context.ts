import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";

const requestClient = new AsyncLocalStorage<SupabaseClient>();

/**
 * Supplies the authenticated request-scoped client to existing server action
 * helpers while a native bearer-token API request is being handled.
 */
export function withRequestSupabaseClient<T>(
  client: SupabaseClient,
  callback: () => T,
): T {
  return requestClient.run(client, callback);
}

export function getRequestSupabaseClient(): SupabaseClient | null {
  return requestClient.getStore() ?? null;
}
