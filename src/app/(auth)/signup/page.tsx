import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { LanguageGlobe } from "@/components/language-picker";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getRequestMessages } from "@/lib/i18n/server";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create your XiAV account and start running your business with your AI team.",
  alternates: { canonical: "/signup" },
  openGraph: { url: "/signup", title: "Create your account | XiAV" },
};

export default async function SignupPage() {
  const configured = isSupabaseConfigured();
  const { messages } = await getRequestMessages();

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label={messages.common.xiavHome}>
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={62} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">{messages.auth.startMinutes}</span>
          <h1>{messages.auth.signupTitle}</h1>
          <p>{messages.auth.signupHelp}</p>
        </div>
        <span className="aside-footnote">{messages.auth.footnote}<br />{messages.auth.footnote2}</span>
      </section>

      <section className="auth-main">
        <div className="auth-language">
          <LanguageGlobe />
        </div>
        <div className="auth-card">
          <span className="eyebrow">{messages.auth.getStarted}</span>
          <h2>{messages.auth.createAccount}</h2>
          <p className="muted">{messages.auth.createHelp}</p>

          {configured ? (
            <AuthForm mode="signup" />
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
