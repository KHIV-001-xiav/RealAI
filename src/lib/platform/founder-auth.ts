import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function requireFounder() {
  if (!isSupabaseConfigured()) redirect("/");

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = !claimsError && typeof claims?.sub === "string" ? claims.sub : null;

  if (!userId) redirect("/login");

  const { data: founder, error } = await supabase
    .from("xiav_platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !founder) redirect("/dashboard");

  return {
    userId,
    email: typeof claims?.email === "string" ? claims.email : "XiAV founder",
  };
}
