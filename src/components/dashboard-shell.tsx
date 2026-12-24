import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/auth/actions";
import {
  AppGlyph,
  BackIcon,
  BellIcon,
  CameraIcon,
  HomeIcon,
  MoreIcon,
  OrdersIcon,
  SearchIcon,
  TalkIcon,
} from "@/components/app-icons";
import { firstNameFrom, navItemById, SIDEBAR_ITEMS } from "@/lib/copy/plain";
import { loadLauncherBadges } from "@/lib/dashboard/launcher-badges";
import { AfricaOutline } from "@/components/africa-outline";

export async function DashboardShell({
  email,
  displayName,
  activeSection,
  notificationCount,
  children,
}: {
  email: string;
  displayName: string;
  activeSection: string;
  notificationCount?: number | null;
  children: ReactNode;
}) {
  const badges = await loadLauncherBadges();
  const isHome = activeSection === "home";
  const app = isHome ? null : navItemById(activeSection === "overview" ? "today" : activeSection);
  const bellCount = typeof notificationCount === "number" ? notificationCount : badges.approvals;
  const showBellBadge = typeof bellCount === "number" && bellCount > 0;
  const ordersCount = badges.orders;
  const showOrdersBadge = typeof ordersCount === "number" && ordersCount > 0;
  const firstName = firstNameFrom(displayName);

  return (
    <main className={isHome ? "dashboard-layout dashboard-layout-home" : "dashboard-layout dashboard-layout-app"}>
      <div className="africa-glow" aria-hidden="true">
        <AfricaOutline className="africa-glow-map africa-glow-map-one" />
        <AfricaOutline className="africa-glow-map africa-glow-map-two" />
      </div>
      <aside className="desktop-sidebar" aria-label="Shop apps">
        <Link className="desktop-brand" href="/dashboard" aria-label="XiAV home">
          <Image src="/xiav-logo.svg" alt="XiAV" width={148} height={52} unoptimized />
        </Link>
        <nav className="desktop-nav">
          {SIDEBAR_ITEMS.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={
                (isHome && item.id === "home") || activeSection === item.id
                  ? "desktop-nav-link desktop-nav-link-active"
                  : "desktop-nav-link"
              }
              aria-current={(isHome && item.id === "home") || activeSection === item.id ? "page" : undefined}
            >
              <AppGlyph id={item.id === "home" ? "home" : item.id} />
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <section className="dashboard-main">
        <header className="desktop-topbar">
          <form className="desktop-search" action="/dashboard/inventory" method="get">
            <SearchIcon />
            <input name="q" type="search" placeholder="Search stock" aria-label="Search stock" />
          </form>
          <p className="working-pill">XiAV is working for you</p>
          <Link className="icon-button" href="/dashboard/approvals" aria-label={showBellBadge ? "Alerts, " + bellCount + " waiting" : "Alerts"}>
            <BellIcon />
            {showBellBadge ? <span className="app-launcher-badge">{bellCount > 99 ? "99+" : bellCount}</span> : null}
          </Link>
          <details className="avatar-menu">
            <summary aria-label="Account menu">
              <span className="account-avatar">{firstName.slice(0, 1).toUpperCase()}</span>
              <span>{firstName}</span>
            </summary>
            <form action={signOutAction}>
              <button className="topbar-signout" type="submit">Sign out</button>
            </form>
          </details>
        </header>

        {isHome ? (
          <header className="home-topbar">
            <Link className="home-brand" href="/dashboard" aria-label="XiAV home">
              <Image src="/xiav-logo.svg" alt="XiAV" width={132} height={46} unoptimized />
            </Link>
            <div className="home-topbar-actions">
              <Link className="icon-button" href="/dashboard/approvals" aria-label={showBellBadge ? "Alerts, " + bellCount + " waiting" : "Alerts"}>
                <BellIcon />
                {showBellBadge ? <span className="app-launcher-badge">{bellCount > 99 ? "99+" : bellCount}</span> : null}
              </Link>
              <details className="avatar-menu">
                <summary aria-label="Account menu">
                  <span className="account-avatar">{firstName.slice(0, 1).toUpperCase()}</span>
                </summary>
                <form action={signOutAction}>
                  <button className="topbar-signout" type="submit">Sign out</button>
                </form>
              </details>
            </div>
          </header>
        ) : (
          <header className="app-topbar">
            <Link className="app-back" href="/dashboard" aria-label="Back to Home">
              <BackIcon />
            </Link>
            <div className="app-topbar-title">
              {app ? (
                <span className="app-topbar-icon" style={{ background: app.color }}>
                  <AppGlyph id={app.id} />
                </span>
              ) : null}
              <div>
                <p className="app-topbar-name">{app?.label ?? "XiAV"}</p>
                <p className="app-topbar-user">{displayName}</p>
              </div>
            </div>
            <form action={signOutAction}>
              <button className="topbar-signout" type="submit">Sign out</button>
            </form>
          </header>
        )}

        <div className="dashboard-content">{children}</div>

        <nav className="phone-bottom-bar" aria-label="Phone shortcuts">
          <Link
            href="/dashboard"
            className={isHome ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={isHome ? "page" : undefined}
            aria-label="Home"
          >
            <HomeIcon />
            <span>Home</span>
          </Link>
          <Link
            href="/dashboard/orders"
            className={activeSection === "orders" ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={activeSection === "orders" ? "page" : undefined}
            aria-label={showOrdersBadge ? "Orders, " + ordersCount + " new" : "Orders"}
          >
            <span className="phone-bottom-icon-wrap">
              <OrdersIcon />
              {showOrdersBadge ? <span className="app-launcher-badge">{ordersCount > 99 ? "99+" : ordersCount}</span> : null}
            </span>
            <span>Orders</span>
          </Link>
          <Link className="phone-camera-button" href="/dashboard/storefront#sell" aria-label="Take a product photo to list and advertise">
            <CameraIcon />
          </Link>
          <Link
            href="/dashboard/ai-team"
            className={activeSection === "ai-team" ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={activeSection === "ai-team" ? "page" : undefined}
            aria-label="Talk to XiAV"
          >
            <TalkIcon />
            <span>Talk</span>
          </Link>
          <Link
            href="/dashboard/plans"
            className={activeSection === "plans" ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={activeSection === "plans" ? "page" : undefined}
            aria-label="More"
          >
            <MoreIcon />
            <span>More</span>
          </Link>
        </nav>
        <span className="sr-only">{email}</span>
      </section>
    </main>
  );
}
