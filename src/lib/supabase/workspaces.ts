import { createClient } from "@/lib/supabase/server";

type OrganisationRow = {
  id: string;
  name: string;
  base_currency: string;
  country_code: string | null;
  timezone: string;
};

type MembershipRow = {
  role: string;
  organisation: OrganisationRow | OrganisationRow[] | null;
};

export async function getActiveWorkspace() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const subject = claimsData?.claims?.sub;

  if (claimsError || typeof subject !== "string" || !subject) {
    return { workspace: null, authenticated: false, error: false, user_id: null };
  }

  const { data, error } = await supabase
    .from("organisation_members")
    .select("role, organisation:organisations!inner(id, name, base_currency, country_code, timezone)")
    .eq("user_id", subject)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) return { workspace: null, authenticated: true, error: true, user_id: subject };

  // Supabase's generated relationship type is not available until database types
  // are generated from the installed schema, so narrow the selected row here.
  const row = data as unknown as MembershipRow | null;
  if (!row?.organisation) {
    return { workspace: null, authenticated: true, error: false };
  }

  const organisation = Array.isArray(row.organisation)
    ? row.organisation[0]
    : row.organisation;

  if (!organisation) return { workspace: null, authenticated: true, error: false };

  return {
    authenticated: true,
    error: false,
    user_id: subject,
    workspace: {
      id: organisation.id,
      name: organisation.name,
      base_currency: organisation.base_currency,
      country_code: organisation.country_code,
      timezone: organisation.timezone,
      role: row.role
    }
  };
}
