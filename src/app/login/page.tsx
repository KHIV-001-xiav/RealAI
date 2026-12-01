import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign in | XiAV",
  description: "Secure access to your XiAV business workspace."
};

export default function LoginPage() {
  const configured = isSupabaseConfigured();

  return (
    <main className="auth-page">
      <div className="auth-panel">
        <Link className="auth-brand" href="/" aria-label="XiAV home">
          <span className="auth-brand-mark">X</span>
          <span className="auth-brand-copy"><strong>XiAV</strong><small>AFRICAN BUSINESS OS</small></span>
        </Link>
        <section className="auth-card">
          <p className="eyebrow">SECURE WORKSPACE ACCESS</p>
          <h1>Welcome to XiAV.</h1>
          <p>Sign in to your business workspace, or create an account to begin.</p>
          {configured ? (
            <AuthForm />
          ) : (
            <div className="auth-setup" role="status">
              Authentication is prepared but not connected yet. Configure these variables after the XiAV development project is active:
              <br /><code>NEXT_PUBLIC_SUPABASE_URL</code>
              <br /><code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>
            </div>
          )}
        </section>
        <Link href="/" className="auth-back">← Return to the sample-data preview</Link>
      </div>
    </main>
  );
}
