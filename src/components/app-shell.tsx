"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const navigation = [
  {
    title: "Workspace",
    items: [{ label: "Overview", href: "/", icon: "◈" }, { label: "Customers", href: "/customers", icon: "◎" }, { label: "Products", href: "/products", icon: "▧" }]
  },
  {
    title: "Operations",
    items: [
      { label: "Orders", href: "/orders", icon: "▤" },
      { label: "Inventory", href: "/inventory", icon: "▦" },
      { label: "Procurement", href: "/procurement", icon: "⇄" },
      { label: "Trade network", href: "/trade", icon: "⌘" }
    ]
  },
  {
    title: "Intelligence",
    items: [
      { label: "AI assistant", href: "/assistant", icon: "✧" },
      { label: "AI workers", href: "/workers", icon: "✳" },
      { label: "Finance", href: "/finance", icon: "◫" }
    ]
  }
];

export function AppShell({ children, workspaceName = "Workspace preview", workspaceSubtitle = "Sample business", isPreview = true }: { children: ReactNode; workspaceName?: string; workspaceSubtitle?: string; isPreview?: boolean }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="app-frame">
      <aside className={"sidebar" + (menuOpen ? " sidebar-open" : "")}>
        <Link className="brand" href="/" onClick={() => setMenuOpen(false)} aria-label="XiAV home">
          <span className="brand-mark">X</span>
          <span className="brand-copy"><strong>XiAV</strong><small>AFRICAN BUSINESS OS</small></span>
        </Link>

        <div className="workspace-switcher">
          <span className="workspace-avatar">K</span>
          <span className="workspace-copy"><strong>{workspaceName}</strong><small>{workspaceSubtitle}</small></span>
          <span className="switcher-chevron">⌄</span>
        </div>

        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map((group) => (
            <div className="nav-group" key={group.title}>
              <p className="nav-heading">{group.title}</p>
              {group.items.map((item) => (
                <Link
                  className={"nav-link" + (pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/")) ? " nav-link-active" : "")}
                  href={item.href}
                  key={item.href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={pathname === item.href ? "page" : undefined}
                >
                  <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.href === "/assistant" ? <span className="nav-new">AI</span> : null}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <Link className={"nav-link" + (pathname === "/settings" ? " nav-link-active" : "")} href="/settings" onClick={() => setMenuOpen(false)}>
            <span className="nav-icon" aria-hidden="true">⚙</span><span>Settings</span>
          </Link>
          <div className="sidebar-note">
            <span className="note-orb">✦</span>
            <strong>Built for business growth</strong>
            <p>One workspace. Clearer decisions. Better coordination.</p>
          </div>
          <div className="profile-row">
            <span className="profile-avatar">K</span>
            <span><strong>{isPreview ? "Workspace preview" : "Signed-in member"}</strong><small>{isPreview ? "Sample account" : workspaceSubtitle}</small></span>
            <span className="profile-menu">•••</span>
          </div>
        </div>
      </aside>

      {menuOpen ? <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} /> : null}

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu-button" type="button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>☰</button>
          <div className="topbar-context"><span className="online-dot" /> {workspaceName} <span className="topbar-divider">/</span> <span>{isPreview ? "Preview" : "Live workspace"}</span></div>
          <div className="topbar-actions">
            {isPreview ? <span className="preview-pill">PREVIEW MODE</span> : null}
            <span className="topbar-date">Workspace preview</span>
            {process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ? <form action="/auth/signout" method="post"><button className="signout-button" type="submit">Sign out</button></form> : null}
            <span className="topbar-user">K</span>
          </div>
        </header>
        <div className="page-content">{children}</div>
        <footer className="app-footer"><span>XiAV</span><span>Designed for the realities of African business.</span><span>{isPreview ? "Foundation preview · Sample data only" : "Secure workspace"}</span></footer>
      </main>
    </div>
  );
}