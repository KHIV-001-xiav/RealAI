"use client";

import { AppErrorScreen } from "@/components/app-error-screen";
import "./globals.css";

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  return (
    <html lang="en" data-accent="blue" data-text-size="normal">
      <body>
        <title>XiAV</title>
        <AppErrorScreen error={error} retry={retry} reset={reset} />
      </body>
    </html>
  );
}
