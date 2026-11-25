"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icon";

const navigation: Array<{ label: string; href: string; icon: IconName }> = [
  { label: "Overview", href: "/", icon: "grid" },
  { label: "Orders", href: "/orders", icon: "shopping-bag" },
  { label: "Customers", href: "/customers", icon: "users" },
  { label: "Inventory", href: "/inventory", icon: "layers" },
  { label: "AI workers", href: "/workers", icon: "sparkles" }
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = navigation.find((item) => item.href === pathname);
  const closeMenu = () => setMobileOpen(false);

  return (
    <div className="app-frame">
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={closeMenu} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar--open" : ""}`}>
        <Link className="brand-lockup" href="/" onClick={closeMenu} aria-label="XiAV home">
          <span className="brand-mark"><Image src="/xiav-mark.svg" alt="" width={38} height={38} priority unoptimized /></span>
          <span className="brand-word">XiAV<span className="brand-period">.</span><small>BUSINESS OPERATING SYSTEM</small></span>
        </Link>

        <div className="workspace-switcher">
          <span className="workspace-avatar">X</span>
          <span className="workspace-copy"><strong>Demo business</strong><small>Preview environment</small></span>
          <Icon name="chevrons-up-down" size={15} />
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          <p className="nav-section-label">WORKSPACE</p>
          {navigation.slice(0, 4).map((item) => {
            const active = pathname === item.href;
            return (
              <Link key={item.href} href={item.href} onClick={closeMenu} className={`nav-link ${active ? "nav-link--active" : ""}`} aria-current={active ? "page" : undefined}>
                <Icon name={item.icon} size={18} /><span>{item.label}</span>
                {item.href === "/orders" && <span className="nav-count">6</span>}
              </Link>
            );
          })}
          <p className="nav-section-label nav-section-label--spaced">INTELLIGENCE</p>
          {navigation.slice(4).map((item) => {
            const active = pathname === item.href;
            return (
              <Link key={item.href} href={item.href} onClick={closeMenu} className={`nav-link ${active ? "nav-link--active" : ""}`} aria-current={active ? "page" : undefined}>
                <Icon name={item.icon} size={18} /><span>{item.label}</span><span className="nav-soon">BUILDING</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help-icon"><Icon name="book-open" size={17} /></div>
          <div><strong>Building XiAV</strong><span>One useful workflow at a time.</span></div>
          <Icon name="arrow-up-right" size={14} />
        </div>
        <div className="sidebar-version">XIAV PREVIEW <span>•</span> v0.1.0</div>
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
            <span className="environment-pill"><span /> DEMO WORKSPACE</span>
            <button className="icon-button" aria-label="Notifications are not available in preview"><Icon name="bell" size={18} /><i /></button>
            <span className="topbar-divider" />
            <span className="topbar-avatar" aria-label="Workspace owner">X</span>
          </div>
        </header>
        <main className="main-content">{children}</main>
        <footer className="app-footer">
          <span>© 2026 XiAV</span>
          <span>Built for the businesses moving Africa forward.</span>
          <span className="footer-status"><i /> Preview environment</span>
        </footer>
      </div>
    </div>
  );
}
