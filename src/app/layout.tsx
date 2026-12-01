import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "XiAV — Business Operating System",
    template: "%s | XiAV",
  },
  description:
    "The AI-powered business operating system built to help African businesses run and grow.",
  applicationName: "XiAV",
  icons: {
    icon: [{ url: "/xiav-mark.svg", type: "image/svg+xml" }],
    apple: "/xiav-mark.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}