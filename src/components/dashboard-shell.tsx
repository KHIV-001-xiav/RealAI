import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/auth/actions";
import { AppGlyph, BackIcon, HomeIcon, TalkIcon, ApprovalsIcon } from "@/components/app-icons";
import { navItemById } from "@/lib/copy/plain";
import { loadLauncherBadges } from "@/lib/dashboard/launcher-badges";

export async function DashboardShell({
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
  const badges = await loadLauncherBadges();
  const isHome = activeSection === "home";
  const app = isHome ? null : navItemById(activeSection === "overview" ? "today" : activeSection);
  const approvalsCount = badges.approvals;
  const showApprovalsBadge = typeof approvalsCount === "number" && approvalsCount > 0;

  return (
    <main className={isHome ? "dashboard-layout dashboard-layout-home" : "dashboard-layout dashboard-layout-app"}>
      <section className="dashboard-main">
        {isHome ? (
          <header className="home-topbar">
            <Link className="home-brand" href="/dashboard" aria-label="XiAV home">
              <Image
                src="/xiav-app-icon.webp"
                alt=""
                width={40}
                height={40}
                unoptimized
              />
              <span>
                <strong>XiAV</strong>
                <small>{displayName}</small>
              </span>
            </Link>
            <form action={signOutAction}>
              <button className="topbar-signout" type="submit">Sign out</button>
            </form>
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
            href="/dashboard/ai-team"
            className={activeSection === "ai-team" ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={activeSection === "ai-team" ? "page" : undefined}
            aria-label="Talk to XiAV"
          >
            <TalkIcon />
            <span>Talk</span>
          </Link>
          <Link
            href="/dashboard/approvals"
            className={activeSection === "approvals" ? "phone-bottom-link phone-bottom-link-active" : "phone-bottom-link"}
            aria-current={activeSection === "approvals" ? "page" : undefined}
            aria-label={showApprovalsBadge ? "Needs OK, " + approvalsCount + " waiting" : "Needs OK"}
          >
            <span className="phone-bottom-icon-wrap">
              <ApprovalsIcon />
              {showApprovalsBadge ? (
                <span className="app-launcher-badge" aria-hidden="true">
                  {approvalsCount > 99 ? "99+" : approvalsCount}
                </span>
              ) : null}
            </span>
            <span>Needs OK</span>
          </Link>
        </nav>
        <span className="sr-only">{email}</span>
      </section>
    </main>
  );
}
