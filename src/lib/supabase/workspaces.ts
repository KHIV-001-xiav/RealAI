import { createClient } from "@/lib/supabase/server";

export async function getActiveWorkspace() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const subject = claimsData?.claims?.sub;

  if (claimsError || typeof subject !== "string" || !subject) {
    return { workspace: null, authenticated: false, error: false };
  }

  const { data, error } = await supabase
    .from("organisation_members")
    .select("role, organisation:organisations!inner(id, name, base_currency, country_code, timezone)")
    .eq("user_id", subject)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) return { workspace: null, authenticated: true, error: true };
  if (!data || !data.organisation || Array.isArray(data.organisation)) {
    return { workspace: null, authenticated: true, error: false };
  }

  const organisation = data.organisation;
  return {
    authenticated: true,
    error: false,
    workspace: {
      id: organisation.id,
      name: organisation.name,
      base_currency: organisation.base_currency,
      country_code: organisation.country_code,
      timezone: organisation.timezone,
      role: data.role
    }
  };
}
