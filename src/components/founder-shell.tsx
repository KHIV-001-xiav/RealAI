import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/auth/actions";

export function FounderShell({
  email,
  active,
  children,
}: {
  email: string;
  active: "overview" | "feedback" | "intelligence" | "accounts" | "marketplace" | "subscriptions";
  children: ReactNode;
}) {
  return (
    <main className="founder-layout">
      <aside className="founder-sidebar">
        <Link href="/founder" className="founder-brand" aria-label="XiAV Founder Console">
          <Image
            src="/xiav-primary-logo.webp"
            alt="XiAV — Intelligence, Innovation, Impact. Africa | And Beyond"
            width={174}
            height={62}
            priority
            unoptimized
            className="founder-brand-logo"
          />
          <span className="founder-brand-caption">FOUNDER CONSOLE</span>
        </Link>

        <div className="founder-sidebar-label">PLATFORM MANAGEMENT</div>
        <nav className="founder-nav" aria-label="Founder navigation">
          <Link href="/founder" className={active === "overview" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">⌂</span> Overview
          </Link>
          <Link href="/founder/intelligence" className={active === "intelligence" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">◈</span> Intelligence
          </Link>
          <Link href="/founder/accounts" className={active === "accounts" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">♙</span> Accounts
          </Link>
          <Link href="/founder/feedback" className={active === "feedback" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">✉</span> Feedback inbox
          </Link>
          <Link href="/founder/subscriptions" className={active === "subscriptions" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">＄</span> Subscriptions
          </Link>
          <Link href="/founder/marketplace-verifications" className={active === "marketplace" ? "founder-nav-link active" : "founder-nav-link"}>
            <span aria-hidden="true">◇</span> Seller verification
          </Link>
        </nav>

        <div className="founder-sidebar-bottom">
          <span className="founder-secure-label"><i /> Founder access verified</span>
          <span className="founder-email" title={email}>{email}</span>
          <form action={signOutAction}>
            <button className="founder-signout" type="submit">Sign out</button>
          </form>
        </div>
      </aside>

      <section className="founder-main">
        <header className="founder-topbar">
          <div>
            <span className="founder-topbar-eyebrow">XIAV / PLATFORM</span>
            <strong>{active === "overview" ? "Founder overview" : active === "intelligence" ? "Platform intelligence" : active === "accounts" ? "Customer accounts" : active === "marketplace" ? "Seller verification" : active === "subscriptions" ? "Subscription operations" : "Visitor feedback"}</strong>
          </div>
          <span className="founder-topbar-pill">PRIVATE CONTROL ROOM</span>
        </header>
        <div className="founder-content">{children}</div>
      </section>
    </main>
  );
}
