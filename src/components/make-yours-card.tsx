"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dismissPersonalisationCardAction } from "@/app/dashboard/profile-actions";
import { useI18n } from "@/components/i18n-provider";

export function MakeYoursCard({
  show,
}: {
  show: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [hidden, setHidden] = useState(!show);
  const [busy, setBusy] = useState(false);

  if (hidden) return null;

  async function later() {
    if (busy) return;
    setBusy(true);
    await dismissPersonalisationCardAction();
    setHidden(true);
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="make-yours-card glass-card" aria-labelledby="make-yours-title">
      <p className="eyebrow">{t("profile.makeYoursEyebrow")}</p>
      <h2 id="make-yours-title">{t("profile.makeYours")}</h2>
      <p className="muted">{t("profile.makeYoursHelp")}</p>
      <div className="profile-actions">
        <Link className="button button-primary" href="/dashboard/settings">{t("profile.startSetup")}</Link>
        <button className="button button-secondary" type="button" disabled={busy} onClick={() => void later()}>
          {t("profile.later")}
        </button>
      </div>
    </section>
  );
}
