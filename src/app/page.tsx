import Image from "next/image";
import Link from "next/link";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business").replace(/\/$/, "");

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "XiAV",
  url: siteUrl,
  logo: siteUrl + "/xiav-primary-logo.webp",
};

export default function HomePage() {
  return (
    <main className="landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <nav className="landing-nav">
        <Link className="brand-lockup landing-brand" href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV — Intelligence, Innovation, Impact" width={174} height={84} priority unoptimized />
        </Link>
        <div className="landing-nav-actions">
          <Link className="nav-login" href="/login">Sign in</Link>
          <Link className="button button-primary button-small" href="/signup">
            Get started
          </Link>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="hero-badge"><i /> THE BUSINESS OPERATING SYSTEM</span>
          <h1>
            Your business.
            <br />
            <span>Your AI team.</span>
            <br />
            One command centre.
          </h1>
          <p>
            XiAV brings your customers, inventory, orders and business
            intelligence together—so you can spend less time managing
            disconnected tools and more time building.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/signup">
              Create your workspace <span aria-hidden="true">→</span>
            </Link>
            <Link className="button button-secondary" href="/login">
              Sign in
            </Link>
          </div>
          <div className="hero-trust">
            <span><i /> Private business workspaces</span>
            <span><i /> Human approval for important actions</span>
          </div>
        </div>

        <div className="hero-visual" aria-label="Illustration of the XiAV business command centre">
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
            <div><b>Inventory</b><small>Connected operations</small></div>
            <span className="float-dot" />
          </div>
          <div className="floating-card float-card-two">
            <span className="float-icon">↗</span>
            <div><b>Business insights</b><small>Clearer decisions</small></div>
            <span className="float-dot" />
          </div>
          <div className="floating-card float-card-three">
            <span className="float-icon">◇</span>
            <div><b>AI team</b><small>Built to take action</small></div>
            <span className="float-dot" />
          </div>
        </div>
      </section>

      <section className="landing-bottom">
        <div>
          <span className="eyebrow">BUILT FOR THE WAY BUSINESS WORKS</span>
          <p>Smart technology. A stronger Africa. One connected foundation for the people building Africa's next generation of businesses.</p>
        </div>
        <span className="landing-version">FOUNDATION RELEASE · 0.1</span>
      </section>
    </main>
  );
}