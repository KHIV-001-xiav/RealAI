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
  const features = [
    { number: "01", title: messages.landing.featureOperationsTitle, copy: messages.landing.featureOperationsCopy },
    { number: "02", title: messages.landing.featureAiTitle, copy: messages.landing.featureAiCopy },
    { number: "03", title: messages.landing.featureTradeTitle, copy: messages.landing.featureTradeCopy },
    { number: "04", title: messages.landing.featureGrowthTitle, copy: messages.landing.featureGrowthCopy },
  ];
  const steps = [
    { number: "01", title: messages.landing.stepOneTitle, copy: messages.landing.stepOneCopy },
    { number: "02", title: messages.landing.stepTwoTitle, copy: messages.landing.stepTwoCopy },
    { number: "03", title: messages.landing.stepThreeTitle, copy: messages.landing.stepThreeCopy },
  ];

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
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={62} priority unoptimized />
        </Link>
        <div className="landing-nav-actions">
          <Link className="landing-feature-link" href="#features">{messages.landing.explore}</Link>
          <Link className="landing-feature-link" href="/marketplace">Marketplace</Link>
          <Link className="landing-feature-link" href="/feedback">Feedback</Link>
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

      <section className="landing-section" id="features" aria-labelledby="landing-features-title">
        <div className="landing-section-heading">
          <span className="eyebrow">{messages.landing.featuresEyebrow}</span>
          <h2 id="landing-features-title">{messages.landing.featuresTitle}</h2>
          <p>{messages.landing.featuresIntro}</p>
        </div>
        <div className="landing-feature-grid">
          {features.map((feature) => (
            <article className="landing-feature-card" key={feature.number}>
              <span className="landing-feature-number">{feature.number}</span>
              <h3>{feature.title}</h3>
              <p>{feature.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-steps-section" id="how-it-works" aria-labelledby="landing-steps-title">
        <div className="landing-section-heading">
          <span className="eyebrow">{messages.landing.howEyebrow}</span>
          <h2 id="landing-steps-title">{messages.landing.howTitle}</h2>
          <p>{messages.landing.howIntro}</p>
        </div>
        <div className="landing-steps-grid">
          {steps.map((step) => (
            <article className="landing-step-card" key={step.number}>
              <span className="landing-step-number">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-trust-section" aria-labelledby="landing-trust-title">
        <div className="landing-trust-mark" aria-hidden="true">◇</div>
        <div>
          <span className="eyebrow">{messages.landing.controlEyebrow}</span>
          <h2 id="landing-trust-title">{messages.landing.controlTitle}</h2>
          <p>{messages.landing.controlCopy}</p>
        </div>
      </section>

      <section className="landing-section landing-limits-section" aria-labelledby="landing-limits-title">
        <div className="landing-section-heading">
          <span className="eyebrow">{messages.landing.limitsEyebrow}</span>
          <h2 id="landing-limits-title">{messages.landing.limitsTitle}</h2>
          <p>{messages.landing.limitsIntro}</p>
        </div>
        <div className="landing-limits-grid">
          <article>
            <h3>{messages.landing.limitsPaymentsTitle}</h3>
            <p>{messages.landing.limitsPaymentsCopy}</p>
          </article>
          <article>
            <h3>{messages.landing.limitsMarketingTitle}</h3>
            <p>{messages.landing.limitsMarketingCopy}</p>
          </article>
          <article>
            <h3>{messages.landing.limitsTradeTitle}</h3>
            <p>{messages.landing.limitsTradeCopy}</p>
          </article>
        </div>
      </section>

      <section className="landing-cta-section">
        <div>
          <span className="eyebrow">{messages.landing.builtFor}</span>
          <h2>{messages.landing.ctaTitle}</h2>
          <p>{messages.landing.ctaCopy}</p>
        </div>
        <Link className="button button-primary" href="/signup">
          {messages.landing.ctaButton} <span aria-hidden="true">→</span>
        </Link>
      </section>

      <footer className="landing-footer">
        <Link href="/" aria-label={messages.common.xiavHome}>
          <Image src="/xiav-primary-logo.webp" alt="XiAV" width={112} height={40} unoptimized />
        </Link>
        <span>{messages.landing.version}</span>
        <Link href="/feedback">Share feedback</Link>
        <Link href="/login">{messages.landing.signIn}</Link>
      </footer>
    </main>
  );
}
