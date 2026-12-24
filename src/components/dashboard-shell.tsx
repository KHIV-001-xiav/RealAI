import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/auth/actions";
import { NAV_ITEMS } from "@/lib/copy/plain";

const navigation = NAV_ITEMS;

export function DashboardShell({
  email,
  displayName,
  activeSection,
  children,
}: {
  email: string;
  displayName: string;
  activeSection: string;
  children: ReactNode;
}) {
  return (
    <main className="dashboard-layout">
      <aside className="sidebar">
        <Link className="brand-lockup dashboard-brand-lockup" href="/" aria-label="XiAV home">
          <Image
            src="/xiav-primary-logo.webp"
            alt="XiAV — Intelligence, Innovation, Impact. Africa and beyond."
            width={164}
            height={78}
            priority
            unoptimized
            className="dashboard-brand-image"
          />
        </Link>
        <div className="sidebar-label">MY BUSINESS</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={activeSection === item.id ? "nav-link nav-link-active" : "nav-link"}
              aria-current={activeSection === item.id ? "page" : undefined}
            >
              <span className="nav-symbol" aria-hidden="true">{item.symbol}</span>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="secure-indicator"><i /> Your records stay private</span>
          <span className="sidebar-email">{email}</span>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-heading">
            <p className="eyebrow">YOUR SHOP TODAY</p>
            <p className="topbar-subtitle">Money, stock and customers in one place.</p>
          </div>
          <div className="topbar-account-actions">
            <div className="account-chip">
              <span className="account-avatar">{displayName.slice(0, 1).toUpperCase()}</span>
              <span className="account-name">{displayName}</span>
            </div>
            <form action={signOutAction}>
              <button className="topbar-signout" type="submit">Sign out</button>
            </form>
          </div>
        </header>
        <div className="dashboard-content">{children}</div>
      </section>
    </main>
  );
}
