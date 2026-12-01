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
    icon: [{ url: "/xiav-app-icon.webp", type: "image/webp" }],
    apple: "/xiav-app-icon.webp",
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