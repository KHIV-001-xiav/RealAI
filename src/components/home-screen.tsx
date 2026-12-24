import Link from "next/link";
import { AppLauncher } from "@/components/app-launcher";
import { TalkHero } from "@/components/talk-hero";
import { DeliveryMap } from "@/components/maps/delivery-map";
import { StoryPhoto } from "@/components/story-photo";
import { AppGlyph } from "@/components/app-icons";
import { formatMoney } from "@/lib/money/currency";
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

export function HomeScreen({
  displayName,
  data,
}: {
  displayName: string;
  data: HomeDashboardData;
}) {
  const greeting = greetingForHour(kampalaHour()) + ", " + firstNameFrom(displayName);
  const emptyWallet = !data.hasSalesToday && data.moneyIn === 0 && data.moneyOut === 0;

  return (
    <div className="home-screen">
      <div className="home-main-col">
        <section className="home-greeting-banner glass-card">
          <div>
            <p className="eyebrow">TODAY</p>
            <h1>{greeting}</h1>
            <p className="muted">Money, stock and orders in one place.</p>
          </div>
        </section>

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
                <strong>{formatMoney(data.moneyIn, data.currency)}</strong>
              </article>
              <article>
                <span>Money out</span>
                <strong>{formatMoney(data.moneyOut, data.currency)}</strong>
              </article>
              <article>
                <span>You kept</span>
                <strong>{formatMoney(data.kept, data.currency)}</strong>
              </article>
            </div>
          )}
        </section>

        <TalkHero />

        {data.stories.length > 0 ? (
          <section className="story-row" aria-label="Shop updates">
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

          {data.deliveryPins.length > 0 ? (
            <section className="delivery-map-card glass-card" aria-labelledby="delivery-map-title">
              <h2 id="delivery-map-title">Deliveries out</h2>
              <DeliveryMap pins={data.deliveryPins} startOpen />
            </section>
          ) : null}
        </div>
      </div>

      <aside className="home-helpers glass-card" aria-labelledby="helpers-title">
        <h2 id="helpers-title">Your AI helpers</h2>
        <ul>
          {data.helpers.map((helper) => (
            <li key={helper.id}>
              <span className={"helper-dot helper-dot-" + helper.tone} aria-hidden="true" />
              <div>
                <strong>{helper.name}</strong>
                <span>{helper.line}</span>
              </div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
