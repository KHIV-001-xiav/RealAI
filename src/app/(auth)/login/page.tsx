import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your XiAV workspace.",
  alternates: { canonical: "/login" },
  openGraph: { url: "/login", title: "Sign in | XiAV" },
};

export default function LoginPage() {
  const configured = isSupabaseConfigured();

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">THE BUSINESS OPERATING SYSTEM</span>
          <h1>Run your business. Leave the busywork to your AI team.</h1>
          <p>
            One place for your customers, inventory, orders and the intelligent
            tools that help you move forward.
          </p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to XiAV</h2>
          <p className="muted">Your business workspace is waiting.</p>

          {configured ? (
            <AuthForm mode="login" />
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