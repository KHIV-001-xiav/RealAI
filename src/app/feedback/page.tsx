import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { FeedbackForm } from "@/components/feedback-form";

export const metadata: Metadata = {
  title: "Share feedback",
  description: "Tell the XiAV team what works, what is confusing and what should improve.",
  alternates: { canonical: "/feedback" },
  robots: { index: false, follow: true },
};

function safePagePath(value: unknown): string {
  if (typeof value !== "string") return "/";
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 300 || /[\s<>\\]/.test(path)) {
    return "/";
  }
  return path;
}

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const params = await searchParams;
  const pagePath = safePagePath(params.from);

  return (
    <main className="feedback-page">
      <div className="feedback-page-shell">
        <header className="feedback-page-header">
          <Link href="/" aria-label="XiAV home">
            <Image src="/xiav-primary-logo.webp" alt="XiAV" width={138} height={49} priority unoptimized />
          </Link>
          <Link className="feedback-back-link" href="/">Back to XiAV <span aria-hidden="true">→</span></Link>
        </header>

        <section className="feedback-card" aria-labelledby="feedback-title">
          <div className="feedback-eyebrow"><span aria-hidden="true">◇</span> HELP US IMPROVE</div>
          <h1 id="feedback-title">Your voice can shape XiAV.</h1>
          <p className="feedback-intro">
            Tell us what is useful, what is confusing, what is broken, or what you wish XiAV could do.
            Your feedback goes directly to the XiAV team.
          </p>
          <FeedbackForm pagePath={pagePath} />
          <p className="feedback-page-footnote">Thank you for helping us build a more useful business platform.</p>
        </section>
      </div>
    </main>
  );
}
