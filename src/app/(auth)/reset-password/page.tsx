import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PasswordUpdateForm } from "@/components/password-recovery-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default async function ResetPasswordPage() {
  const configured = isSupabaseConfigured();

  if (!configured) {
    return (
      <main className="auth-layout">
        <section className="auth-aside">
          <Link className="brand-lockup auth-brand-lockup" href="/" aria-label="XiAV home">
            <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
          </Link>
          <div className="auth-aside-copy">
            <span className="eyebrow">ACCOUNT RECOVERY</span>
            <h1>Secure your XiAV account.</h1>
          </div>
        </section>
        <section className="auth-main">
          <div className="auth-card">
            <h2>Reset password</h2>
            <p className="muted">Authentication is not configured. Please request a new reset link later.</p>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();

  if (error || !userData.user) {
    redirect("/forgot-password?issue=expired");
  }

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">ACCOUNT RECOVERY</span>
          <h1>Choose a strong new password.</h1>
          <p>Use at least eight characters. Keep it private and do not reuse a password from another account.</p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">NEW PASSWORD</span>
          <h2>Secure your account</h2>
          <p className="muted">Enter your new password twice to confirm it.</p>
          <PasswordUpdateForm />
        </div>
      </section>
    </main>
  );
}
