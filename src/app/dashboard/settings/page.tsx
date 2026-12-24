import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { LanguageSettings } from "@/components/language-picker";
import { getRequestMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", claims.sub).maybeSingle();
  const displayName = profile?.display_name || (email.includes("@") ? email.split("@")[0] : email);
  const { messages } = await getRequestMessages();

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="settings">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">{messages.settings.title.toUpperCase()}</p>
            <h1>{messages.settings.title}</h1>
            <p className="muted">{messages.settings.help}</p>
          </div>
        </div>
        <LanguageSettings />
      </section>
    </DashboardShell>
  );
}
