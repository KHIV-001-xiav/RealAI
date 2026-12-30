"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function FeedbackLauncher() {
  const pathname = usePathname();
  if (pathname === "/feedback") return null;

  const from = pathname && pathname.startsWith("/") && !pathname.startsWith("//")
    ? pathname
    : "/";

  return (
    <Link
      className="feedback-launcher"
      href={"/feedback?from=" + encodeURIComponent(from)}
      aria-label="Share feedback about XiAV"
    >
      <span aria-hidden="true">✦</span>
      <span>Feedback</span>
    </Link>
  );
}
