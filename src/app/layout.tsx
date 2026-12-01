import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "XiAV — African business operating system",
    template: "%s | XiAV"
  },
  description: "One intelligent workspace for African business operations, AI workers, and trade coordination.",
  applicationName: "XiAV"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}