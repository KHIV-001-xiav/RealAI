import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "XiAV — Simple shop money and stock",
    template: "%s | XiAV",
  },
  description:
    "XiAV helps African shops see money in, money out and what they kept. Track stock, customers and sales in plain words.",
  applicationName: "XiAV",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "XiAV",
    title: "XiAV — Business Operating System",
    description:
      "XiAV helps African shops see money in, money out and what they kept.",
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
      "XiAV helps African shops see money in, money out and what they kept.",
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
