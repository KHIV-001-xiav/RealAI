import Link from "next/link";
import { NAV_ITEMS } from "@/lib/copy/plain";
import { badgeForApp, type LauncherBadges } from "@/lib/dashboard/badge-for-app";
import { AppGlyph } from "@/components/app-icons";

export function AppLauncher({ badges }: { badges: LauncherBadges }) {
  return (
    <nav className="app-launcher" aria-label="Shop apps">
      {NAV_ITEMS.map((item) => {
        const count = badgeForApp(item.id, badges);
        const showBadge = typeof count === "number" && count > 0;
        const badgeLabel = showBadge
          ? item.id === "approvals"
            ? count + " waiting for your OK"
            : item.id === "orders"
              ? count + " new order" + (count === 1 ? "" : "s")
              : count + " running low"
          : "";
        return (
          <Link
            key={item.id}
            href={item.href}
            className="app-launcher-item"
            aria-label={showBadge ? item.label + ", " + badgeLabel : item.label}
          >
            <span className={"app-launcher-icon app-launcher-icon-" + item.id} style={{ background: item.color }}>
              <AppGlyph id={item.id} />
              {showBadge ? (
                <span className="app-launcher-badge" aria-hidden="true">
                  {count > 99 ? "99+" : count}
                </span>
              ) : null}
            </span>
            <span className="app-launcher-label">{item.shortLabel}</span>
          </Link>
        );
      })}
    </nav>
  );
}
