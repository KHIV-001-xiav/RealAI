"use client";

import { AppErrorScreen } from "@/components/app-error-screen";

export default function DashboardError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  return <AppErrorScreen error={error} retry={retry} reset={reset} />;
}
