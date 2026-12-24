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
          <span className="eyebrow">MADE FOR AFRICAN SHOPS</span>
          <h1>See your money. Keep your shop moving.</h1>
          <p>
            Sign in to record sales, check stock and ask XiAV in plain words.
          </p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to XiAV</h2>
          <p className="muted">Your shop records are waiting.</p>

          {configured ? (
            <AuthForm mode="login" />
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