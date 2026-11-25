import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "RealAI — Business operating system",
    template: "%s | RealAI"
  },
  description: "One intelligent workspace for African business operations, AI workers, and trade coordination.",
  applicationName: "RealAI"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}