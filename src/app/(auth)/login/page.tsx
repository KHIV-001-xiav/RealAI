import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { LanguageGlobe } from "@/components/language-picker";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getRequestMessages } from "@/lib/i18n/server";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your XiAV workspace.",
  alternates: { canonical: "/login" },
  openGraph: { url: "/login", title: "Sign in | XiAV" },
};

export default async function LoginPage() {
  const configured = isSupabaseConfigured();
  const { messages } = await getRequestMessages();

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label={messages.common.xiavHome}>
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={62} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">{messages.auth.madeFor}</span>
          <h1>{messages.auth.loginTitle}</h1>
          <p>{messages.auth.loginHelp}</p>
        </div>
        <span className="aside-footnote">{messages.auth.footnote}<br />{messages.auth.footnote2}</span>
      </section>

      <section className="auth-main">
        <div className="auth-language">
          <LanguageGlobe />
        </div>
        <div className="auth-card">
          <span className="eyebrow">{messages.auth.welcome}</span>
          <h2>{messages.auth.signIn}</h2>
          <p className="muted">{messages.auth.waiting}</p>

          {configured ? (
            <AuthForm mode="login" />
          ) : (
            <div className="setup-notice" role="status">
              <strong>{messages.auth.notConnected}</strong>
              <p>{messages.auth.notConnectedHelp}</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
