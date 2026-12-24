"use client";

import Link from "next/link";
import { NAV_ITEMS } from "@/lib/copy/plain";
import { badgeForApp, type LauncherBadges } from "@/lib/dashboard/badge-for-app";
import { AppGlyph } from "@/components/app-icons";
import { useI18n } from "@/components/i18n-provider";

export function AppLauncher({ badges }: { badges: LauncherBadges }) {
  const { messages, t } = useI18n();
  const labels: Record<string, { label: string; shortLabel: string }> = {
    sell: { label: messages.nav.sell, shortLabel: messages.nav.sell },
    money: { label: messages.nav.money, shortLabel: messages.nav.money },
    inventory: { label: messages.nav.stock, shortLabel: messages.nav.stockShort },
    orders: { label: messages.nav.orders, shortLabel: messages.nav.orders },
    customers: { label: messages.nav.customers, shortLabel: messages.nav.customers },
    riders: { label: messages.nav.riders, shortLabel: messages.nav.riders },
    suppliers: { label: messages.nav.suppliers, shortLabel: messages.nav.suppliersShort },
    supplies: { label: messages.nav.supplies, shortLabel: messages.nav.supplies },
    approvals: { label: messages.nav.approvals, shortLabel: messages.nav.approvalsShort },
    storefront: { label: messages.nav.shop, shortLabel: messages.nav.shop },
    plans: { label: messages.nav.plans, shortLabel: messages.nav.plans },
    "ai-team": { label: messages.nav.talk, shortLabel: messages.nav.talkShort },
  };

  return (
    <nav className="app-launcher" aria-label={messages.common.shopApps}>
      {NAV_ITEMS.map((item) => {
        const copy = labels[item.id] ?? { label: item.label, shortLabel: item.shortLabel };
        const count = badgeForApp(item.id, badges);
        const showBadge = typeof count === "number" && count > 0;
        const badgeLabel = showBadge
          ? item.id === "approvals"
            ? t("home.waitingOkCount", { count })
            : item.id === "orders"
              ? (count === 1 ? t("home.newOrders", { count }) : t("home.newOrdersMany", { count }))
              : t("home.runningLowCount", { count })
          : "";
        return (
          <Link
            key={item.id}
            href={item.href}
            className="app-launcher-item"
            aria-label={showBadge ? copy.label + ", " + badgeLabel : copy.label}
          >
            <span className={"app-launcher-icon app-launcher-icon-" + item.id} style={{ background: item.color }}>
              <AppGlyph id={item.id} />
              {showBadge ? (
                <span className="app-launcher-badge" aria-hidden="true">
                  {count > 99 ? "99+" : count}
                </span>
              ) : null}
            </span>
            <span className="app-launcher-label">{copy.shortLabel}</span>
          </Link>
        );
      })}
    </nav>
  );
}
