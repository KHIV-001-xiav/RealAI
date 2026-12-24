import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { ProfileSettings } from "@/components/profile-settings";
import { getRequestMessages } from "@/lib/i18n/server";
import { loadSignedInPersonalisation } from "@/lib/profile/load";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const personal = await loadSignedInPersonalisation();
  if (!personal) redirect("/login");
  const { messages } = await getRequestMessages();

  return (
    <DashboardShell email={personal.email} displayName={personal.displayName} activeSection="settings">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">{messages.profile.title.toUpperCase()}</p>
            <h1>{messages.profile.title}</h1>
            <p className="muted">{messages.profile.help}</p>
          </div>
        </div>
        <ProfileSettings userId={personal.userId} prefs={personal.profile} shop={personal.shop} />
      </section>
    </DashboardShell>
  );
}
