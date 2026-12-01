import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { getWorkspaceContext } from "@/lib/supabase/workspace";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "XiAV — Business Operating System", template: "%s | XiAV" },
  description: "An intelligent operating workspace for African businesses: customers, orders, inventory and AI-assisted decisions.",
  applicationName: "XiAV",
  icons: {
    icon: [{ url: "/xiav-mark.svg", type: "image/svg+xml" }],
    apple: "/xiav-mark.svg"
  }
};

export const viewport: Viewport = {
  themeColor: "#07162d",
  width: "device-width",
  initialScale: 1
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { workspace } = await getWorkspaceContext();
  return <html lang="en"><body><AppShell workspaceName={workspace?.name ?? "Your business"}>{children}</AppShell></body></html>;
}
