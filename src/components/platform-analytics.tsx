"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function PlatformAnalytics() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === lastPath.current) return;
    lastPath.current = pathname;

    let referrerHost: string | undefined;
    try {
      const referrer = document.referrer;
      if (referrer) {
        const parsed = new URL(referrer);
        if (parsed.hostname !== window.location.hostname) {
          referrerHost = parsed.hostname.toLowerCase().slice(0, 180);
        }
      }
    } catch {
      // Ignore malformed referrer values.
    }

    void fetch("/api/platform-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventName: "page_view",
        route: pathname,
        referrerHost,
      }),
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {
      // Analytics is best-effort and must never affect navigation.
    });
  }, [pathname]);

  return null;
}
