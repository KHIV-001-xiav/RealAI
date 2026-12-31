import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { I18nProvider } from "@/components/i18n-provider";
import { LocaleBootstrap } from "@/components/language-picker";
import { BuildRefresh } from "@/components/build-refresh";
import { getRequestLocale } from "@/lib/i18n/server";
import { htmlLang } from "@/lib/i18n/locales";
import { loadSignedInPersonalisation } from "@/lib/profile/load";
import "./globals.css";
import "./landing.css";
import "./feedback.css";
import { FeedbackLauncher } from "@/components/feedback-launcher";
import { PlatformAnalytics } from "@/components/platform-analytics";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "XiAV — AI Business Workspace for African Businesses",
    template: "%s | XiAV",
  },
  description:
    "Bring customers, products, stock, orders and daily money records into one workspace, with practical AI assistance and human-controlled approvals.",
  applicationName: "XiAV",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "XiAV",
    title: "XiAV — AI Business Workspace",
    description:
      "Manage business records, follow orders and ask XiAV for help, while keeping important decisions in your hands.",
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
        <PlatformAnalytics />
        <FeedbackLauncher />
        <Analytics />
      </body>
    </html>
  );
}
