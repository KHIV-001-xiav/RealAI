"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { NAV_ITEMS } from "@/lib/copy/plain";
import { badgeForApp, type LauncherBadges } from "@/lib/dashboard/badge-for-app";
import { AppGlyph } from "@/components/app-icons";
import { useI18n } from "@/components/i18n-provider";
import { saveFavouriteAppsAction } from "@/app/dashboard/profile-actions";
import { MAX_FAVOURITE_APPS, orderAppsForHome, type BusinessType } from "@/lib/profile/prefs";

export function AppLauncher({
  badges,
  favouriteApps = [],
  businessType = null,
}: {
  badges: LauncherBadges;
  favouriteApps?: string[];
  businessType?: BusinessType | null;
}) {
  const { messages, t } = useI18n();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pinned, setPinned] = useState(favouriteApps);
  const [busy, setBusy] = useState(false);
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

  const orderedIds = useMemo(
    () => orderAppsForHome({ favouriteApps: pinned, businessType }),
    [pinned, businessType],
  );
  const items = orderedIds
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter((item): item is (typeof NAV_ITEMS)[number] => Boolean(item));

  function togglePin(id: string) {
    setPinned((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_FAVOURITE_APPS) return current;
      return [...current, id];
    });
  }

  function movePin(id: string, direction: -1 | 1) {
    setPinned((current) => {
      const index = current.indexOf(id);
      if (index < 0) return current;
      const next = [...current];
      const swap = index + direction;
      if (swap < 0 || swap >= next.length) return current;
      [next[index], next[swap]] = [next[swap], next[index]];
      return next;
    });
  }

  async function finishEdit() {
    if (!editing) {
      setEditing(true);
      return;
    }
    setBusy(true);
    await saveFavouriteAppsAction(pinned);
    setBusy(false);
    setEditing(false);
    router.refresh();
  }

  return (
    <div className="app-launcher-wrap">
      <div className="app-launcher-toolbar">
        <p className="muted">{editing ? t("profile.favouritesHelp") : t("profile.apps")}</p>
        <button className="button button-secondary button-small" type="button" disabled={busy} onClick={() => void finishEdit()}>
          {editing ? t("profile.doneEditing") : t("common.edit")}
        </button>
      </div>
      <nav className={editing ? "app-launcher is-editing" : "app-launcher"} aria-label={messages.common.shopApps}>
        {items.map((item) => {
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
          const isPinned = pinned.includes(item.id);
          if (editing) {
            return (
              <div key={item.id} className={isPinned ? "app-launcher-item is-pinned" : "app-launcher-item"}>
                <button
                  type="button"
                  className="app-launcher-edit"
                  onClick={() => togglePin(item.id)}
                  aria-pressed={isPinned}
                  aria-label={(isPinned ? t("profile.unpin") : t("profile.pin")) + " " + copy.label}
                >
                  <span className={"app-launcher-icon app-launcher-icon-" + item.id} style={{ background: item.color }}>
                    <AppGlyph id={item.id} />
                  </span>
                  <span className="app-launcher-label">{copy.shortLabel}</span>
                </button>
                {isPinned ? (
                  <span className="app-launcher-move">
                    <button type="button" onClick={() => movePin(item.id, -1)} aria-label={t("profile.moveUp")}>↑</button>
                    <button type="button" onClick={() => movePin(item.id, 1)} aria-label={t("profile.moveDown")}>↓</button>
                  </span>
                ) : null}
              </div>
            );
          }
          return (
            <Link
              key={item.id}
              href={item.href}
              className={isPinned ? "app-launcher-item is-pinned" : "app-launcher-item"}
              aria-label={showBadge ? copy.label + ", " + badgeLabel : copy.label}
              onContextMenu={(event) => {
                event.preventDefault();
                setEditing(true);
              }}
              onPointerDown={(event) => {
                const target = event.currentTarget;
                const timer = window.setTimeout(() => setEditing(true), 550);
                const clear = () => window.clearTimeout(timer);
                target.addEventListener("pointerup", clear, { once: true });
                target.addEventListener("pointerleave", clear, { once: true });
              }}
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
    </div>
  );
}
