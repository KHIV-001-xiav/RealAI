import Link from "next/link";
import { AppLauncher } from "@/components/app-launcher";
import { TalkHero } from "@/components/talk-hero";
import { DeliveryMap } from "@/components/maps/delivery-map";
import { StoryPhoto } from "@/components/story-photo";
import { AfricaOutline } from "@/components/africa-outline";
import { AppGlyph } from "@/components/app-icons";
import { firstNameFrom, greetingForHour } from "@/lib/copy/plain";
import type { HomeDashboardData } from "@/lib/dashboard/home-data";
import { getRequestMessages } from "@/lib/i18n/server";
import { translate } from "@/lib/i18n/translate";
import { MakeYoursCard } from "@/components/make-yours-card";
import { orderHelpersForBusiness, type BusinessType } from "@/lib/profile/prefs";

function kampalaHour(now = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    hour: "numeric",
    hour12: false,
  }).format(now);
  const value = Number(hour);
  return value === 24 ? 0 : value;
}

function walletFigure(amount: number): string {
  return Math.round(amount).toLocaleString("en-UG");
}

function countFigure(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("en-UG");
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

export async function HomeScreen({
  displayName,
  data,
  favouriteApps = [],
  businessType = null,
  showMakeYours = false,
}: {
  displayName: string;
  data: HomeDashboardData;
  favouriteApps?: string[];
  businessType?: BusinessType | null;
  showMakeYours?: boolean;
}) {
  const { messages } = await getRequestMessages();
  const greeting = greetingForHour(kampalaHour(), messages.greeting);
  const firstName = firstNameFrom(displayName, messages.common.there);
  const helpers = orderHelpersForBusiness(data.helpers, businessType);
  const emptyWallet = !data.hasSalesToday && data.moneyIn === 0 && data.moneyOut === 0;
  const t = (path: string, vars?: Record<string, string | number>) => translate(messages as never, path, vars);

  return (
    <div className="home-screen">
      <div className="home-main-col">
        <h1 className="phone-greeting">
          {greeting}, {firstName}
        </h1>

        <MakeYoursCard show={showMakeYours} />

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
              <h2 id="wallet-title">{messages.home.today}</h2>
              <Link href="/dashboard/today">{messages.home.seeDetails}</Link>
            </div>
            {data.cashUnavailable ? (
              <p className="muted">{messages.home.cashLoadFailed}</p>
            ) : emptyWallet ? (
              <p className="wallet-empty">{messages.home.noSalesYet}</p>
            ) : (
              <div className="wallet-grid">
                <article>
                  <span>{messages.home.moneyIn}</span>
                  <strong>{walletFigure(data.moneyIn)}</strong>
                  <small>{data.currency}</small>
                </article>
                <article>
                  <span>{messages.home.moneyOut}</span>
                  <strong>{walletFigure(data.moneyOut)}</strong>
                  <small>{data.currency}</small>
                </article>
                <article>
                  <span>{messages.home.youKept}</span>
                  <strong>{walletFigure(data.kept)}</strong>
                  <small>{data.currency}</small>
                </article>
              </div>
            )}
          </section>

          <TalkHero />
        </div>

        <section className="wallet-card glass-card" aria-labelledby="business-pulse-title">
          <div className="wallet-card-top">
            <h2 id="business-pulse-title">{messages.home.businessPulseTitle}</h2>
            <span className="eyebrow">{messages.home.businessPulseReadOnly}</span>
          </div>
          <div className="wallet-grid">
            <article>
              <span>{messages.home.pendingApprovals}</span>
              <strong>{countFigure(data.badges.approvals)}</strong>
              <small><Link href="/dashboard/approvals">{messages.home.reviewApprovals}</Link></small>
            </article>
            <article>
              <span>{messages.home.newOrderRequests}</span>
              <strong>{countFigure(data.badges.orders)}</strong>
              <small><Link href="/dashboard/orders">{messages.home.openOrders}</Link></small>
            </article>
            <article>
              <span>{messages.home.productsLowOnStock}</span>
              <strong>{countFigure(data.badges.stock)}</strong>
              <small><Link href="/dashboard/inventory">{messages.home.viewStock}</Link></small>
            </article>
          </div>
          <p className="muted">{messages.home.businessPulseHelp}</p>
        </section>

        {data.stories.length > 0 ? (
          <section className="story-row" aria-label={messages.home.whatsNew}>
            <p className="story-row-label">{messages.home.whatsNew}</p>
            {data.stories.map((story) => (
              <Link key={story.id} href={story.href} className="story-bubble">
                <span className="story-avatar">
                  {story.imagePath ? <StoryPhoto path={story.imagePath} name={t(story.labelKey)} /> : null}
                  <AppGlyph id={story.icon} />
                </span>
                <span>{t(story.labelKey)}</span>
              </Link>
            ))}
          </section>
        ) : null}

        <div className="home-phone-apps">
          <AppLauncher badges={data.badges} favouriteApps={favouriteApps} businessType={businessType} />
        </div>

        <div className="home-split">
          <section className="needs-you-card glass-card" aria-labelledby="needs-you-title">
            <div className="needs-you-top">
              <h2 id="needs-you-title">{messages.home.needsYou}</h2>
              {data.needsYou.length > 0 ? <span className="needs-you-count">{data.needsYou.length}</span> : null}
              <Link href="/dashboard/approvals">{messages.home.viewAll}</Link>
            </div>
            {data.needsYou.length === 0 ? (
              <p className="muted">{messages.home.nothingNeedsYou}</p>
            ) : (
              <ul>
                {data.needsYou.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.titleKey ? t(item.titleKey, item.titleVars) : item.title}</strong>
                      <span>{item.detailKey ? t(item.detailKey) : item.detail}</span>
                    </div>
                    <Link className="button button-primary needs-you-action" href={item.href}>
                      {item.action === "Approve" ? messages.home.approve : item.action === "Reorder" ? messages.home.reorder : item.action === "Track" ? messages.home.track : messages.common.open}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="delivery-map-card glass-card" aria-labelledby="delivery-map-title">
            <h2 id="delivery-map-title">{messages.home.deliveries}</h2>
            {data.deliveryPins.length > 0 ? (
              <DeliveryMap pins={data.deliveryPins} startOpen />
            ) : (
              <div className="map-placeholder">
                <AfricaOutline className="map-placeholder-africa" />
                <p>{messages.home.noDeliveries}</p>
              </div>
            )}
          </section>
        </div>
      </div>

      <aside className="home-helpers glass-card" aria-labelledby="helpers-title">
        <h2 id="helpers-title">{messages.home.helpers}</h2>
        <ul>
          {helpers.map((helper) => (
            <li key={helper.id}>
              <span
                className="helper-icon"
                style={{ background: HELPER_COLORS[helper.id] ?? "#1E6BFF" }}
              >
                <AppGlyph id={HELPER_ICONS[helper.id] ?? "home"} />
              </span>
              <div>
                <strong>{t(helper.nameKey)}</strong>
                <span>{t(helper.lineKey, helper.lineVars)}</span>
              </div>
              <span className={"helper-dot helper-dot-" + helper.tone} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
