import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "XiAV — Business Operating System",
    template: "%s | XiAV",
  },
  description:
    "XiAV is the AI-powered business operating system built to help African businesses run and grow. Manage customers, inventory, orders and business intelligence in one place.",
  applicationName: "XiAV",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "XiAV",
    title: "XiAV — Business Operating System",
    description:
      "XiAV is the AI-powered business operating system built to help African businesses run and grow.",
    url: "/",
    images: [
      {
        url: "/xiav-primary-logo.webp",
        alt: "XiAV — Intelligence, Innovation, Impact",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "XiAV — Business Operating System",
    description:
      "XiAV is the AI-powered business operating system built to help African businesses run and grow.",
    images: ["/xiav-primary-logo.webp"],
  },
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
