import Link from "next/link";
import { redirect } from "next/navigation";
import { OrganisationForm } from "@/components/organisation-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Create your workspace | XiAV",
  description: "Set up your business workspace in XiAV."
};

export default async function OnboardingPage() {
  if (!isSupabaseConfigured()) redirect("/");

  const result = await getActiveWorkspace();
  if (!result.authenticated) redirect("/login");
  if (result.workspace) redirect("/workspace");

  return (
    <main className="auth-page">
      <div className="auth-panel">
        <Link className="auth-brand" href="/" aria-label="XiAV home">
          <span className="auth-brand-mark">X</span>
          <span className="auth-brand-copy"><strong>XiAV</strong><small>AFRICAN BUSINESS OS</small></span>
        </Link>
        <section className="auth-card">
          <p className="eyebrow">STEP 1 · YOUR BUSINESS</p>
          <h1>Set up your workspace.</h1>
          <p>Tell XiAV which business this workspace belongs to. You will become its first owner.</p>
          {result.error ? (
            <div className="auth-setup" role="alert">
              The workspace database is not ready yet. The development project must be active and the reviewed XiAV schema must be installed before onboarding can be completed.
            </div>
          ) : <OrganisationForm />}
        </section>
        <form action="/auth/signout" method="post" className="auth-back"><button type="submit" className="onboarding-signout">Sign out or use another account</button></form>
      </div>
    </main>
  );
}
