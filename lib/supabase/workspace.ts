import { createClient } from "@/lib/supabase/server";

export type WorkspaceSummary = {
  id: string;
  name: string;
  country_code: string;
  default_currency: string;
};

export async function getWorkspaceContext() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || typeof userId !== "string") {
    return { supabase, userId: null, role: null, workspace: null };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (membershipError || !membership) {
    return { supabase, userId, role: null, workspace: null };
  }

  const { data: workspace, error: workspaceError } = await supabase
    .from("organizations")
    .select("id, name, country_code, default_currency")
    .eq("id", membership.organization_id)
    .maybeSingle();

  if (workspaceError || !workspace) {
    return { supabase, userId, role: membership.role, workspace: null };
  }

  return { supabase, userId, role: membership.role, workspace: workspace as WorkspaceSummary };
}
