import type { SupabaseClient } from "@supabase/supabase-js";

export async function recordAuditEvent(input: {
  supabase: SupabaseClient;
  organizationId: string;
  actorId: string;
  eventType: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await input.supabase.from("audit_events").insert({
    organization_id: input.organizationId,
    actor_id: input.actorId,
    event_type: input.eventType.slice(0, 100),
    resource_type: input.resourceType.slice(0, 80),
    resource_id: input.resourceId ?? null,
    details: input.details ?? {},
  });

  // Audit writes must never hide a completed business action. If the
  // migration has not been applied yet, the primary record still stands.
  if (error) {
    console.error("[XiAV audit write skipped]", error.code ?? "unknown");
  }
}
