import Image from "next/image";
import Link from "next/link";
import { PasswordResetRequestForm } from "@/components/password-recovery-form";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="brand-lockup auth-brand-lockup" href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">ACCOUNT RECOVERY</span>
          <h1>Get back to the work that matters.</h1>
          <p>Securely recover access to your XiAV business workspace. We will never ask you to share your password with anyone.</p>
        </div>
        <span className="aside-footnote">INTELLIGENCE • INNOVATION • IMPACT<br />AFRICA | AND BEYOND</span>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <span className="eyebrow">FORGOT PASSWORD</span>
          <h2>Reset your password</h2>
          <p className="muted">Enter the email address on your XiAV account. We will send a reset link when an account matches.</p>

          {configured ? (
            <PasswordResetRequestForm />
          ) : (
            <div className="setup-notice" role="status">
              <strong>Authentication is not configured</strong>
              <p>Please try again after the XiAV deployment has been configured.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
