import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/auth/actions";

const navigation = [
  { id: "overview", label: "Overview", href: "/dashboard", symbol: "◫" },
  { id: "customers", label: "Customers", href: "/dashboard/customers", symbol: "▤" },
  { id: "inventory", label: "Inventory", href: "/dashboard/inventory", symbol: "▦" },
  { id: "orders", label: "Orders", href: "/dashboard/orders", symbol: "↗" },
  { id: "ai-team", label: "AI team", href: "/dashboard/ai-team", symbol: "◇" },
  { id: "approvals", label: "Approvals", href: "/dashboard/approvals", symbol: "◷" },
  { id: "storefront", label: "Storefront", href: "/dashboard/storefront", symbol: "↗" },
  { id: "network", label: "Trade network", href: "/dashboard/network", symbol: "◎" },
] as const;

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
        <div className="sidebar-label">WORKSPACE</div>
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
          <span className="secure-indicator"><i /> Secure workspace</span>
          <span className="sidebar-email">{email}</span>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-heading">
            <p className="eyebrow">YOUR COMMAND CENTRE</p>
            <p className="topbar-subtitle">Business operations, in one place.</p>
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
