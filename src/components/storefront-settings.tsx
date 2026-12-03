import Link from "next/link";
import { saveStorefrontSettings } from "@/app/dashboard/storefront-actions";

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

export function StorefrontSettings({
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
  const settingsByWorkspace = new Map(
    settings.map((setting) => [setting.organization_id, setting]),
  );

  const errorMessage = error === "slug-taken"
    ? "That store address is already in use. Choose a different address."
    : error === "role"
      ? "Only a workspace owner, admin or manager can change storefront settings."
      : error === "invalid-details"
        ? "Check the store name, address, description and WhatsApp number, then try again."
        : error
          ? "XiAV could not save these settings. Check your workspace access and try again."
          : null;

  return (
    <section className="module-page storefront-settings-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">CUSTOMER EXPERIENCE</p>
          <h1>Your public storefront</h1>
          <p className="muted">
            Give each business a simple catalogue that customers can open on their phones.
          </p>
        </div>
      </div>

      {saved && <p className="inline-notice success-notice">Storefront settings saved.</p>}
      {errorMessage && <p className="inline-notice error-notice">{errorMessage}</p>}

      <div className="storefront-info-banner">
        <span className="storefront-info-icon" aria-hidden="true">↗</span>
        <div>
          <strong>What customers can see</strong>
          <p>
            Only active product names, categories, units and selling prices are shown.
            Cost prices, stock movements, customer records and private orders remain
            inside your business dashboard.
          </p>
        </div>
      </div>

      {workspaces.length === 0 ? (
        <div className="empty-state storefront-empty">
          <div className="empty-state-icon">◇</div>
          <h3>Create a business workspace first</h3>
          <p>Your customer storefront will be connected to a workspace and its product catalogue.</p>
          <Link className="button button-primary" href="/dashboard">Open dashboard</Link>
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
                    <span className="eyebrow">BUSINESS WORKSPACE</span>
                    <h2>{workspace.name}</h2>
                  </div>
                  <span className={published ? "storefront-state storefront-state-live" : "storefront-state"}>
                    {published ? "Published" : "Not published"}
                  </span>
                </header>

                {canManage ? (
                  <form action={saveStorefrontSettings} className="storefront-config-form">
                    <input type="hidden" name="organization_id" value={workspace.id} />
                    <div className="storefront-fields-grid">
                      <label className="field">
                        Store name
                        <input
                          name="store_name"
                          defaultValue={setting?.store_name ?? workspace.name}
                          minLength={2}
                          maxLength={120}
                          required
                        />
                      </label>
                      <label className="field">
                        Store web address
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
                      Short description
                      <textarea
                        name="description"
                        defaultValue={setting?.description ?? ""}
                        rows={3}
                        maxLength={500}
                        placeholder="What does your business sell or provide?"
                      />
                    </label>

                    <label className="field">
                      WhatsApp number
                      <input
                        name="whatsapp_phone"
                        type="tel"
                        inputMode="tel"
                        defaultValue={setting?.whatsapp_phone ?? ""}
                        placeholder="256772123456"
                        maxLength={24}
                      />
                      <span className="field-help">Include the country code, for example 256 for Uganda. Leave blank to hide the WhatsApp contact button.</span>
                    </label>

                    <div className="storefront-publish-row">
                      <label className="field">
                        Store visibility
                        <select name="is_published" defaultValue={published ? "true" : "false"}>
                          <option value="false">Unpublished — only workspace members can see settings</option>
                          <option value="true">Published — customers can browse active products</option>
                        </select>
                      </label>
                      <button className="button button-primary" type="submit">Save storefront</button>
                    </div>
                    <p className="storefront-url-preview">
                      Public link: <code>/store/{slug}</code>
                    </p>
                  </form>
                ) : (
                  <p className="muted">
                    Your role is {workspace.role}. Ask a workspace owner, admin or manager to manage this storefront.
                  </p>
                )}

                {published && (
                  <Link className="storefront-open-link" href={"/store/" + slug} target="_blank">
                    Open customer storefront <span aria-hidden="true">↗</span>
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="module-helper">
        This first release is a public product catalogue. Customers can browse and contact
        the business; public checkout, customer accounts and order tracking are the next phase.
      </p>
    </section>
  );
}
