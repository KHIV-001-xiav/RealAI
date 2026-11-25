import Link from "next/link";
import { redirect } from "next/navigation";
import { createOrganization } from "@/app/onboarding/actions";
import { createClient } from "@/lib/supabase/server";

type OnboardingPageProps = {
  searchParams: Promise<{ error?: string }>;
};

const errorMessages: Record<string, string> = {
  details: "Enter a business name and your name. Both must be within the stated limits.",
  location: "Enter a two-letter country code and a three-letter currency code.",
  workspace: "We could not check your business workspace. Please try again.",
  profile: "We could not save your profile. Please try again.",
  organization: "We could not create your business workspace. Check the business name and try again."
};

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();

  if (!claimsData?.claims?.sub) {
    redirect("/login");
  }

  const { data: organizations, error } = await supabase
    .from("organizations")
    .select("id")
    .limit(1);

  if (!error && organizations && organizations.length > 0) {
    redirect("/");
  }

  return (
    <main className="auth-page">
      <section className="auth-card auth-card--wide" aria-labelledby="onboarding-title">
        <Link className="auth-brand" href="/" aria-label="XiAV home">
          <span className="auth-brand-mark">X</span>
          <span>XiAV<span className="auth-brand-period">.</span></span>
        </Link>

        <p className="auth-eyebrow">BUSINESS SETUP · STEP 1 OF 1</p>
        <h1 id="onboarding-title">Create your workspace.</h1>
        <p className="auth-description">
          Set up the business that will own your customers, products, orders and team.
          You will be its first owner.
        </p>

        {params.error && (
          <p className="auth-message auth-message--error" role="alert">
            {errorMessages[params.error] ?? "Workspace setup failed. Please try again."}
          </p>
        )}

        <form className="auth-form" action={createOrganization}>
          <label htmlFor="businessName">Business or organisation name</label>
          <input id="businessName" name="businessName" type="text" minLength={2} maxLength={120} required placeholder="e.g. Kampala Grain Traders" />

          <label htmlFor="ownerName">Your name</label>
          <input id="ownerName" name="ownerName" type="text" maxLength={120} required placeholder="Your full name" />

          <div className="auth-field-grid">
            <div>
              <label htmlFor="countryCode">Country code</label>
              <input id="countryCode" name="countryCode" type="text" minLength={2} maxLength={2} required defaultValue="UG" />
            </div>
            <div>
              <label htmlFor="currency">Default currency</label>
              <input id="currency" name="currency" type="text" minLength={3} maxLength={3} required defaultValue="UGX" />
            </div>
          </div>

          <button className="auth-submit" type="submit">Create business workspace</button>
        </form>

        <p className="auth-security-note">
          XiAV creates your owner membership in the same database transaction as your workspace.
          Team invitations and role changes will be added in a later step.
        </p>
      </section>
    </main>
  );
}
