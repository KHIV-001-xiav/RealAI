import Link from "next/link";
import { saveStorefrontSettings } from "@/app/dashboard/storefront-actions";
import { getRequestMessages } from "@/lib/i18n/server";

type Workspace = {
  id: string;
  name: string;
  slug: string;
  default_currency: string;
  role: string;
};

type StorefrontSetting = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string;
  whatsapp_phone: string | null;
  currency: string;
  is_published: boolean;
};

export async function StorefrontSettings({
  workspaces,
  settings,
  saved,
  error,
}: {
  workspaces: Workspace[];
  settings: StorefrontSetting[];
  saved: boolean;
  error?: string;
}) {
  const { messages } = await getRequestMessages();
  const settingsByWorkspace = new Map(
    settings.map((setting) => [setting.organization_id, setting]),
  );

  const errorMessage = error === "slug-taken"
    ? messages.shop.slugTaken
    : error === "role"
      ? messages.shop.role
      : error === "invalid-details"
        ? messages.shop.invalid
        : error
          ? messages.shop.saveFailed
          : null;

  return (
    <section className="module-page storefront-settings-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">{messages.shop.eyebrow}</p>
          <h1>{messages.shop.title}</h1>
          <p className="muted">{messages.shop.help}</p>
        </div>
      </div>

      {saved && <p className="inline-notice success-notice">{messages.shop.saved}</p>}
      {errorMessage && <p className="inline-notice error-notice">{errorMessage}</p>}

      <div className="storefront-info-banner">
        <span className="storefront-info-icon" aria-hidden="true">↗</span>
        <div>
          <strong>{messages.shop.seeTitle}</strong>
          <p>{messages.shop.seeHelp}</p>
        </div>
      </div>

      {workspaces.length === 0 ? (
        <div className="empty-state storefront-empty">
          <div className="empty-state-icon">◇</div>
          <h3>{messages.shop.saveFirst}</h3>
          <p>{messages.shop.usesStock}</p>
          <Link className="button button-primary" href="/dashboard">{messages.shop.openHome}</Link>
        </div>
      ) : (
        <div className="storefront-config-list">
          {workspaces.map((workspace) => {
            const setting = settingsByWorkspace.get(workspace.id);
            const slug = setting?.store_slug ?? workspace.slug;
            const published = setting?.is_published ?? false;
            const canManage = ["owner", "admin", "manager"].includes(workspace.role);

            return (
              <article className="storefront-config-card" key={workspace.id}>
                <header className="storefront-config-heading">
                  <div>
                    <span className="eyebrow">{messages.shop.workspace}</span>
                    <h2>{workspace.name}</h2>
                  </div>
                  <span className={published ? "storefront-state storefront-state-live" : "storefront-state"}>
                    {published ? messages.shop.published : messages.shop.notPublished}
                  </span>
                </header>

                {canManage ? (
                  <form action={saveStorefrontSettings} className="storefront-config-form">
                    <input type="hidden" name="organization_id" value={workspace.id} />
                    <div className="storefront-fields-grid">
                      <label className="field">
                        {messages.shop.storeName}
                        <input
                          name="store_name"
                          defaultValue={setting?.store_name ?? workspace.name}
                          minLength={2}
                          maxLength={120}
                          required
                        />
                      </label>
                      <label className="field">
                        {messages.shop.storeAddress}
                        <span className="storefront-url-field">
                          <span>/store/</span>
                          <input
                            name="store_slug"
                            defaultValue={slug}
                            minLength={2}
                            maxLength={80}
                            pattern="[a-z0-9]+(-[a-z0-9]+)*"
                            required
                          />
                        </span>
                      </label>
                    </div>

                    <label className="field">
                      {messages.shop.description}
                      <textarea
                        name="description"
                        defaultValue={setting?.description ?? ""}
                        rows={3}
                        maxLength={500}
                        placeholder={messages.shop.descriptionPlaceholder}
                      />
                    </label>

                    <label className="field">
                      {messages.shop.whatsapp}
                      <input
                        name="whatsapp_phone"
                        type="tel"
                        inputMode="tel"
                        defaultValue={setting?.whatsapp_phone ?? ""}
                        placeholder="256772123456"
                        maxLength={24}
                      />
                      <span className="field-help">{messages.shop.whatsappHelp}</span>
                    </label>

                    <div className="storefront-publish-row">
                      <label className="field">
                        {messages.shop.visibility}
                        <select name="is_published" defaultValue={published ? "true" : "false"}>
                          <option value="false">{messages.shop.unpublishedHelp}</option>
                          <option value="true">{messages.shop.publishedHelp}</option>
                        </select>
                      </label>
                      <button className="button button-primary" type="submit">{messages.shop.save}</button>
                    </div>
                    <p className="storefront-url-preview">
                      {messages.shop.publicLink} <code>/store/{slug}</code>
                    </p>
                  </form>
                ) : (
                  <p className="muted">
                    {messages.shop.roleHelp.replace("{role}", workspace.role)}
                  </p>
                )}

                {published && (
                  <Link className="storefront-open-link" href={"/store/" + slug} target="_blank">
                    {messages.shop.openStore} <span aria-hidden="true">↗</span>
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="module-helper">
        {messages.shop.firstRelease}
      </p>
    </section>
  );
}
