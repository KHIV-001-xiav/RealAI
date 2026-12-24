import Link from "next/link";
import { AppLauncher } from "@/components/app-launcher";
import { TalkHero } from "@/components/talk-hero";
import { DeliveryMap } from "@/components/maps/delivery-map";
import { StoryPhoto } from "@/components/story-photo";
import { AfricaOutline } from "@/components/africa-outline";
import { AppGlyph } from "@/components/app-icons";
import { firstNameFrom, greetingForHour } from "@/lib/copy/plain";
import type { HomeDashboardData } from "@/lib/dashboard/home-data";

function kampalaHour(now = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    hour: "numeric",
    hour12: false,
  }).format(now);
  return Number(hour);
}

function walletFigure(amount: number): string {
  return Math.round(amount).toLocaleString("en-UG");
}

const HELPER_COLORS: Record<string, string> = {
  sales: "#12B886",
  marketing: "#7C5CFF",
  stock: "#F08C00",
  money: "#1E6BFF",
  delivery: "#22D3EE",
  supplies: "#D6336C",
};

const HELPER_ICONS: Record<string, string> = {
  sales: "orders",
  marketing: "megaphone",
  stock: "inventory",
  money: "money",
  delivery: "riders",
  supplies: "truck",
};

export function HomeScreen({
  displayName,
  data,
}: {
  displayName: string;
  data: HomeDashboardData;
}) {
  const greeting = greetingForHour(kampalaHour());
  const firstName = firstNameFrom(displayName);
  const emptyWallet = !data.hasSalesToday && data.moneyIn === 0 && data.moneyOut === 0;

  return (
    <div className="home-screen">
      <div className="home-main-col">
        <h1 className="phone-greeting">
          {greeting}, {firstName}
        </h1>

        <section className="home-greeting-banner glass-card">
          <div>
            <h1>
              {greeting},
              <br />
              {firstName}
            </h1>
          </div>
          <div className="greeting-visual" aria-hidden="true">
            <AfricaOutline className="greeting-africa" />
          </div>
        </section>

        <div className="home-hero-row">
          <section className="wallet-card glass-card" aria-labelledby="wallet-title">
            <div className="wallet-card-top">
              <h2 id="wallet-title">Today</h2>
              <Link href="/dashboard/today">See details</Link>
            </div>
            {data.cashUnavailable ? (
              <p className="muted">XiAV could not load today’s money. Refresh and try again.</p>
            ) : emptyWallet ? (
              <p className="wallet-empty">No sales yet today</p>
            ) : (
              <div className="wallet-grid">
                <article>
                  <span>Money in</span>
                  <strong>{walletFigure(data.moneyIn)}</strong>
                  <small>{data.currency}</small>
                </article>
                <article>
                  <span>Money out</span>
                  <strong>{walletFigure(data.moneyOut)}</strong>
                  <small>{data.currency}</small>
                </article>
                <article>
                  <span>You kept</span>
                  <strong>{walletFigure(data.kept)}</strong>
                  <small>{data.currency}</small>
                </article>
              </div>
            )}
          </section>

          <TalkHero />
        </div>

        {data.stories.length > 0 ? (
          <section className="story-row" aria-label="What's new">
            <p className="story-row-label">What's new</p>
            {data.stories.map((story) => (
              <Link key={story.id} href={story.href} className="story-bubble">
                <span className="story-avatar">
                  {story.imagePath ? <StoryPhoto path={story.imagePath} name={story.label} /> : null}
                  <AppGlyph id={story.icon} />
                </span>
                <span>{story.label}</span>
              </Link>
            ))}
          </section>
        ) : null}

        <div className="home-phone-apps">
          <AppLauncher badges={data.badges} />
        </div>

        <div className="home-split">
          <section className="needs-you-card glass-card" aria-labelledby="needs-you-title">
            <div className="needs-you-top">
              <h2 id="needs-you-title">Needs you</h2>
              {data.needsYou.length > 0 ? <span className="needs-you-count">{data.needsYou.length}</span> : null}
              <Link href="/dashboard/approvals">View all</Link>
            </div>
            {data.needsYou.length === 0 ? (
              <p className="muted">Nothing needs you right now.</p>
            ) : (
              <ul>
                {data.needsYou.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                    <Link className="button button-primary needs-you-action" href={item.href}>
                      {item.action}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="delivery-map-card glass-card" aria-labelledby="delivery-map-title">
            <h2 id="delivery-map-title">Deliveries</h2>
            {data.deliveryPins.length > 0 ? (
              <DeliveryMap pins={data.deliveryPins} startOpen />
            ) : (
              <div className="map-placeholder">
                <AfricaOutline className="map-placeholder-africa" />
                <p>No deliveries out right now</p>
              </div>
            )}
          </section>
        </div>
      </div>

      <aside className="home-helpers glass-card" aria-labelledby="helpers-title">
        <h2 id="helpers-title">Your AI helpers</h2>
        <ul>
          {data.helpers.map((helper) => (
            <li key={helper.id}>
              <span
                className="helper-icon"
                style={{ background: HELPER_COLORS[helper.id] ?? "#1E6BFF" }}
              >
                <AppGlyph id={HELPER_ICONS[helper.id] ?? "home"} />
              </span>
              <div>
                <strong>{helper.name}</strong>
                <span>{helper.line}</span>
              </div>
              <span className={"helper-dot helper-dot-" + helper.tone} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
