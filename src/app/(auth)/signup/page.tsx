import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create your XiAV account and start running your business with your AI team.",
  alternates: { canonical: "/signup" },
  openGraph: { url: "/signup", title: "Create your account | XiAV" },
};

export default function SignupPage() {
  const configured = isSupabaseConfigured();

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">START IN A FEW MINUTES</span>
          <h1>A simple app for shops that never kept books.</h1>
          <p>
            Create an account, write your business name, and start recording
            money in and money out.
          </p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">GET STARTED</span>
          <h2>Create your account</h2>
          <p className="muted">Use your email and a password you can remember.</p>

          {configured ? (
            <AuthForm mode="signup" />
          ) : (
            <div className="setup-notice" role="status">
              <strong>XiAV is not connected yet</strong>
              <p>
                The person who set up this app still needs to add the business database keys. Please try again later.
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}