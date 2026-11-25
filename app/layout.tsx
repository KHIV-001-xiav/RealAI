import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "XiAV — Business Operating System", template: "%s | XiAV" },
  description: "An intelligent operating workspace for African businesses: customers, orders, inventory and AI-assisted decisions.",
  applicationName: "XiAV"
};

export const viewport: Viewport = {
  themeColor: "#07162d",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body><AppShell>{children}</AppShell></body></html>;
}
