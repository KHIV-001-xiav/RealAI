"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PhotoUploadField } from "@/components/photo-upload-field";
import { LanguageSettings } from "@/components/language-picker";
import { useI18n } from "@/components/i18n-provider";
import {
  saveAppearanceAction,
  saveAvatarUrlAction,
  saveDisplayNameAction,
  saveFavouriteAppsAction,
  saveNotificationPrefsAction,
  saveShopBrandAction,
  saveVoicePreferenceAction,
} from "@/app/dashboard/profile-actions";
import {
  ACCENTS,
  BUSINESS_TYPES,
  LUGANDA_SPEAKERS,
  MAX_FAVOURITE_APPS,
  canEditShopBrand,
  type NotificationPrefs,
  type ProfilePrefs,
  type ShopBrand,
  type TextSize,
  type VoicePreference,
} from "@/lib/profile/prefs";
import { persistVoicePreference } from "@/lib/speech/play-xiav-speech";
import { NAV_ITEMS } from "@/lib/copy/plain";

export function ProfileSettings({
  userId,
  prefs,
  shop,
}: {
  userId: string;
  prefs: ProfilePrefs;
  shop: ShopBrand;
}) {
  const { t, locale, messages } = useI18n();
  const appLabels: Record<string, string> = {
    sell: messages.nav.sell,
    money: messages.nav.money,
    inventory: messages.nav.stockShort,
    orders: messages.nav.orders,
    customers: messages.nav.customers,
    riders: messages.nav.riders,
    suppliers: messages.nav.suppliersShort,
    supplies: messages.nav.supplies,
    approvals: messages.nav.approvalsShort,
    storefront: messages.nav.shop,
    plans: messages.nav.plans,
    "ai-team": messages.nav.talkShort,
  };
  const router = useRouter();
  const [name, setName] = useState(prefs.displayName ?? "");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<VoicePreference>(prefs.voicePreference);
  const [favourites, setFavourites] = useState(prefs.favouriteApps);
  const [notes, setNotes] = useState<NotificationPrefs>(prefs.notificationPrefs);
  const canBrand = canEditShopBrand(shop.role);

  const typeLabels = useMemo(() => ({
    shop: t("profile.typeShop"),
    restaurant: t("profile.typeRestaurant"),
    salon: t("profile.typeSalon"),
    farm: t("profile.typeFarm"),
    pharmacy: t("profile.typePharmacy"),
    wholesale: t("profile.typeWholesale"),
    services: t("profile.typeServices"),
    other: t("profile.typeOther"),
  }), [t]);

  async function run(action: () => Promise<{ ok: boolean; message: string }>) {
    if (busy) return;
    setBusy(true);
    const result = await action();
    setNotice(result.message);
    setBusy(false);
    if (result.ok) router.refresh();
  }

  function toggleFavourite(id: string) {
    setFavourites((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_FAVOURITE_APPS) return current;
      return [...current, id];
    });
  }

  return (
    <div className="profile-settings">
      <section className="glass-card profile-card" aria-labelledby="profile-photo-title">
        <h2 id="profile-photo-title">{t("profile.photo")}</h2>
        <p className="muted">{t("profile.photoHelp")}</p>
        <PhotoUploadField
          kind="avatar"
          name={name || t("common.there")}
          currentUrl={prefs.avatarUrl}
          folder={userId}
          onSaved={(url) => saveAvatarUrlAction(url)}
        />
      </section>

      <section className="glass-card profile-card" aria-labelledby="profile-name-title">
        <h2 id="profile-name-title">{t("profile.name")}</h2>
        <p className="muted">{t("profile.nameHelp")}</p>
        <label className="field">
          <span>{t("profile.name")}</span>
          <input value={name} maxLength={80} placeholder={t("profile.namePlaceholder")} onChange={(event) => setName(event.target.value)} />
        </label>
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void run(() => saveDisplayNameAction(name))}>
          {t("profile.saveName")}
        </button>
      </section>

      {shop.organizationId ? (
        <section className="glass-card profile-card" aria-labelledby="shop-logo-title">
          <h2 id="shop-logo-title">{t("profile.shopLogo")}</h2>
          <p className="muted">{t("profile.shopLogoHelp")}</p>
          <PhotoUploadField
            kind="logo"
            name={shop.shopName || t("public.shop")}
            currentUrl={shop.logoUrl}
            folder={shop.organizationId}
            disabled={!canBrand}
            onSaved={(url) => saveShopBrandAction({ organizationId: shop.organizationId!, logoUrl: url })}
          />
          {!canBrand ? <p className="muted">{t("profile.logoDenied")}</p> : null}
        </section>
      ) : null}

      {shop.organizationId ? (
        <section className="glass-card profile-card" aria-labelledby="business-type-title">
          <h2 id="business-type-title">{t("profile.businessType")}</h2>
          <p className="muted">{t("profile.businessTypeHelp")}</p>
          <div className="choice-grid">
            {BUSINESS_TYPES.map((type) => (
              <button
                key={type}
                className={shop.businessType === type ? "button button-primary" : "button button-secondary"}
                type="button"
                disabled={!canBrand || busy}
                onClick={() => void run(() => saveShopBrandAction({ organizationId: shop.organizationId!, businessType: type }))}
              >
                {typeLabels[type]}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <LanguageSettings />

      <section className="glass-card profile-card" aria-labelledby="voice-title">
        <h2 id="voice-title">{t("profile.voice")}</h2>
        <p className="muted">{t("profile.voiceHelp")}</p>
        {locale === "lg" ? (
          <div className="choice-grid">
            {LUGANDA_SPEAKERS.map((speaker) => (
              <button
                key={speaker.name}
                className={voice.lg === speaker.name || (!voice.lg && speaker.name === "Namuli") ? "button button-primary" : "button button-secondary"}
                type="button"
                disabled={busy}
                onClick={() => {
                  const next = { ...voice, lg: speaker.name };
                  setVoice(next);
                  persistVoicePreference(next);
                  void run(() => saveVoicePreferenceAction(next));
                }}
              >
                {speaker.name} · {speaker.gender === "female" ? t("profile.female") : t("profile.male")}
              </button>
            ))}
          </div>
        ) : (
          <div className="choice-grid">
            {(["female", "male"] as const).map((gender) => (
              <button
                key={gender}
                className={(locale === "sw" ? voice.sw : voice.en) === gender || (!(locale === "sw" ? voice.sw : voice.en) && gender === "female") ? "button button-primary" : "button button-secondary"}
                type="button"
                disabled={busy}
                onClick={() => {
                  const next = locale === "sw" ? { ...voice, sw: gender } : { ...voice, en: gender };
                  setVoice(next);
                  persistVoicePreference(next);
                  void run(() => saveVoicePreferenceAction(next));
                }}
              >
                {gender === "female" ? t("profile.female") : t("profile.male")}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="glass-card profile-card" aria-labelledby="accent-title">
        <h2 id="accent-title">{t("profile.accent")}</h2>
        <div className="choice-grid">
          {ACCENTS.map((accent) => (
            <button
              key={accent}
              className={prefs.accent === accent ? "button button-primary" : "button button-secondary"}
              type="button"
              disabled={busy}
              onClick={() => {
                document.documentElement.dataset.accent = accent;
                void run(() => saveAppearanceAction({ accent }));
              }}
            >
              {t("profile.accent" + accent[0].toUpperCase() + accent.slice(1))}
            </button>
          ))}
        </div>
        <h2>{t("profile.textSize")}</h2>
        <div className="choice-grid">
          {(["normal", "large"] as TextSize[]).map((size) => (
            <button
              key={size}
              className={prefs.textSize === size ? "button button-primary" : "button button-secondary"}
              type="button"
              disabled={busy}
              onClick={() => {
                document.documentElement.dataset.textSize = size;
                void run(() => saveAppearanceAction({ textSize: size }));
              }}
            >
              {size === "large" ? t("profile.textLarge") : t("profile.textNormal")}
            </button>
          ))}
        </div>
      </section>

      <section className="glass-card profile-card" aria-labelledby="favourites-title">
        <h2 id="favourites-title">{t("profile.favourites")}</h2>
        <p className="muted">{t("profile.favouritesHelp")}</p>
        <div className="choice-grid">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={favourites.includes(item.id) ? "button button-primary" : "button button-secondary"}
              type="button"
              onClick={() => toggleFavourite(item.id)}
            >
              {favourites.includes(item.id) ? t("profile.unpin") : t("profile.pin")} · {appLabels[item.id] ?? item.shortLabel}
            </button>
          ))}
        </div>
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void run(() => saveFavouriteAppsAction(favourites))}>
          {t("common.save")}
        </button>
      </section>

      <section className="glass-card profile-card" aria-labelledby="alerts-title">
        <h2 id="alerts-title">{t("profile.notifications")}</h2>
        {([
          ["new_orders", "profile.notifyOrders"],
          ["low_stock", "profile.notifyStock"],
          ["deliveries", "profile.notifyDeliveries"],
          ["supplier_replies", "profile.notifySuppliers"],
        ] as const).map(([key, label]) => (
          <label key={key} className="toggle-row">
            <span>{t(label)}</span>
            <input
              type="checkbox"
              checked={notes[key]}
              onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.checked }))}
            />
          </label>
        ))}
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void run(() => saveNotificationPrefsAction(notes))}>
          {t("common.save")}
        </button>
      </section>

      {notice ? <p className="inline-notice" role="status">{notice}</p> : null}
    </div>
  );
}
