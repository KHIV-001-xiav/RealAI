"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icon";
import { SignOutButton } from "@/components/sign-out-button";
import { QuickCommand } from "@/components/quick-command";

const workspaceLinks: Array<{ label: string; href: string; icon: IconName }> = [
  { label: "Overview", href: "/", icon: "grid" },
  { label: "Talk to XiAV", href: "/assistant", icon: "messages" },
  { label: "Sales", href: "/sales", icon: "chart" },
  { label: "Orders", href: "/orders", icon: "shopping-bag" },
  { label: "Customers", href: "/customers", icon: "users" },
  { label: "Inventory", href: "/inventory", icon: "layers" },
  { label: "Finance", href: "/finance", icon: "wallet" }
];

const intelligenceLinks: Array<{ label: string; href: string; icon: IconName }> = [
  { label: "AI workers", href: "/workers", icon: "diamond" },
  { label: "Intelligence", href: "/intelligence", icon: "brain" },
  { label: "Trade network", href: "/trade", icon: "globe" }
];

export function AppShell({ children, workspaceName = "Your business" }: { children: ReactNode; workspaceName?: string }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const allLinks = [...workspaceLinks, ...intelligenceLinks, { label: "Settings", href: "/settings", icon: "shield-check" as const }];
  const current = allLinks.find((item) => item.href === pathname);
  const closeMenu = () => setMobileOpen(false);

  if (pathname === "/welcome" || pathname === "/login" || pathname === "/signup" || pathname === "/onboarding") {
    return <>{children}</>;
  }

  const renderLink = (item: (typeof allLinks)[number]) => {
    const active = pathname === item.href;
    return (
      <Link key={item.href} href={item.href} onClick={closeMenu} className={`nav-link ${active ? "nav-link--active" : ""}`} aria-current={active ? "page" : undefined}>
        <Icon name={item.icon} size={18} />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="app-frame">
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={closeMenu} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar--open" : ""}`}>
        <Link className="brand-lockup" href="/" onClick={closeMenu} aria-label="XiAV home">
          <Image
            src="/xiav-wordmark.svg"
            alt="XiAV — Intelligence, Innovation, Impact"
            width={168}
            height={46}
            priority
            unoptimized
            className="brand-wordmark-image"
          />
        </Link>

        <div className="workspace-switcher">
          <span className="workspace-avatar">
            <Image src="/xiav-mark.svg" alt="" width={32} height={32} unoptimized />
          </span>
          <span className="workspace-copy"><strong>{workspaceName}</strong><small>Secure workspace</small></span>
          <Icon name="chevrons-up-down" size={15} />
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          <p className="nav-section-label">WORKSPACE</p>
          {workspaceLinks.map(renderLink)}
          <p className="nav-section-label nav-section-label--spaced">INTELLIGENCE</p>
          {intelligenceLinks.map(renderLink)}
          <p className="nav-section-label nav-section-label--spaced">PREFERENCES</p>
          {renderLink({ label: "Settings", href: "/settings", icon: "shield-check" })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help-icon"><Icon name="book-open" size={17} /></div>
          <div><strong>Building XiAV</strong><span>One useful workflow at a time.</span></div>
          <Icon name="arrow-up-right" size={14} />
        </div>
        <div className="sidebar-version">XIAV PREVIEW <span>•</span> v0.2.0</div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen}>
              <Icon name="menu" size={20} />
            </button>
            <div className="breadcrumb"><span>WORKSPACE</span><Icon name="chevron-right" size={13} /><strong>{current?.label ?? "Overview"}</strong></div>
          </div>
          <div className="topbar-right">
            <span className="environment-pill"><span /> CONNECTED</span>
            <SignOutButton />
            <button className="icon-button" aria-label="Notifications are not available in preview"><Icon name="bell" size={18} /><i /></button>
            <span className="topbar-divider" />
            <span className="topbar-avatar" aria-label="Workspace owner">{workspaceName.slice(0, 1).toUpperCase() || "X"}</span>
          </div>
        </header>
        <main className="main-content">{children}</main>
        <footer className="app-footer">
          <span>© 2026 XiAV</span>
          <span>Built for the businesses moving Africa forward.</span>
          <span className="footer-status"><i /> Preview environment</span>
        </footer>
      </div>
      <QuickCommand />
    </div>
  );
}
