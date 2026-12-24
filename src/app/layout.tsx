import type { Metadata } from "next";
import { I18nProvider } from "@/components/i18n-provider";
import { LocaleBootstrap } from "@/components/language-picker";
import { BuildRefresh } from "@/components/build-refresh";
import { getRequestLocale } from "@/lib/i18n/server";
import { htmlLang } from "@/lib/i18n/locales";
import { loadSignedInPersonalisation } from "@/lib/profile/load";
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getRequestLocale();
  const personal = await loadSignedInPersonalisation();
  return (
    <html
      lang={htmlLang(locale)}
      data-accent={personal?.profile.accent ?? "blue"}
      data-text-size={personal?.profile.textSize ?? "normal"}
    >
      <body>
        <I18nProvider locale={locale}>
          <LocaleBootstrap />
          <BuildRefresh />
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
