"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { shouldReloadForBuild } from "@/lib/errors/build-id";
import { clearRetryAttempt } from "@/lib/errors/reload-guard";

const EMBEDDED_BUILD_ID = process.env.NEXT_PUBLIC_XIAV_BUILD_ID ?? "";

export function BuildRefresh() {
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/build-id", { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { id?: string } | null) => {
        if (cancelled) return;
        if (shouldReloadForBuild(EMBEDDED_BUILD_ID, payload?.id ?? "")) {
          window.location.reload();
          return;
        }
        clearRetryAttempt(window.sessionStorage);
      })
      .catch(() => {
        // A failed build check should never block the shop.
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
