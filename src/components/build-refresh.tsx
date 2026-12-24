"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { clearRetryAttempt, rememberBuildId } from "@/lib/errors/reload-guard";

export function BuildRefresh() {
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/build-id", { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { id?: string } | null) => {
        if (cancelled || !payload?.id) return;
        const status = rememberBuildId(window.sessionStorage, payload.id);
        if (status === "changed") {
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
