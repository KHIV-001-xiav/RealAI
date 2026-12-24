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
          <span className="eyebrow">BUILD WITH CLARITY</span>
          <h1>Your business deserves more than another chatbot.</h1>
          <p>
            XiAV is being built to understand your operations, organise your
            work and help your team take action—with your approval.
          </p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">GET STARTED</span>
          <h2>Create your account</h2>
          <p className="muted">Start by creating your secure XiAV identity.</p>

          {configured ? (
            <AuthForm mode="signup" />
          ) : (
            <div className="setup-notice" role="status">
              <strong>One setup step remains</strong>
              <p>
                Add the Supabase project URL and publishable key from
                <code> .env.local</code>. Follow the setup guide in
                <code> docs/DEVELOPMENT.md</code>.
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}