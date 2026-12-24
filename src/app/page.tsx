import Image from "next/image";
import Link from "next/link";
import { LanguageGlobe } from "@/components/language-picker";
import { getRequestMessages } from "@/lib/i18n/server";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business").replace(/\/$/, "");

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "XiAV",
  url: siteUrl,
  logo: siteUrl + "/xiav-primary-logo.webp",
};

export default async function HomePage() {
  const { messages } = await getRequestMessages();
  return (
    <main className="landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <nav className="landing-nav">
        <Link className="brand-lockup landing-brand" href="/" aria-label={messages.common.xiavHome}>
          <Image src="/xiav-logo.svg" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={62} priority unoptimized />
        </Link>
        <div className="landing-nav-actions">
          <LanguageGlobe />
          <Link className="nav-login" href="/login">{messages.landing.signIn}</Link>
          <Link className="button button-primary button-small" href="/signup">
            {messages.landing.getStarted}
          </Link>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="hero-badge"><i /> {messages.landing.badge}</span>
          <h1>
            {messages.landing.title1}
            <br />
            <span>{messages.landing.title2}</span>
            <br />
            {messages.landing.title3}
          </h1>
          <p>{messages.landing.intro}</p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/signup">
              {messages.landing.startFree} <span aria-hidden="true">→</span>
            </Link>
            <Link className="button button-secondary" href="/login">
              {messages.landing.signIn}
            </Link>
          </div>
          <div className="hero-trust">
            <span><i /> {messages.landing.privateRecords}</span>
            <span><i /> {messages.landing.changesWait}</span>
          </div>
        </div>

        <div className="hero-visual" aria-label={messages.landing.illustration}>
          <div className="visual-glow" />
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="visual-core">
            <Image src="/xiav-app-icon.webp" alt="" width={82} height={82} unoptimized />
            <strong>XiAV</strong>
            <small>INTELLIGENCE • INNOVATION • IMPACT</small>
          </div>
          <div className="floating-card float-card-one">
            <span className="float-icon">▦</span>
            <div><b>{messages.landing.stock}</b><small>{messages.landing.seeLeft}</small></div>
            <span className="float-dot" />
          </div>
          <div className="floating-card float-card-two">
            <span className="float-icon">↗</span>
            <div><b>{messages.landing.kept}</b><small>{messages.landing.simpleDaily}</small></div>
            <span className="float-dot" />
          </div>
          <div className="floating-card float-card-three">
            <span className="float-icon">◇</span>
            <div><b>{messages.landing.talk}</b><small>{messages.landing.askPlain}</small></div>
            <span className="float-dot" />
          </div>
        </div>
      </section>

      <section className="landing-bottom">
        <div>
          <span className="eyebrow">{messages.landing.builtFor}</span>
          <p>{messages.landing.simpleTools}</p>
        </div>
        <span className="landing-version">{messages.landing.version}</span>
      </section>
    </main>
  );
}
