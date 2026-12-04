import Link from "next/link";
import {
  createDemandRequest,
  saveBusinessNetworkProfile,
  saveSupplyListing,
  submitSupplierOffer,
  markNetworkNotificationRead,
  selectTradeOffer,
  respondToTradeAgreement,
  confirmTradeAgreement,
  dispatchTradeAgreement,
  confirmTradeReceipt,
  cancelTradeAgreement,
} from "@/app/dashboard/network-actions";

type Workspace = {
  id: string;
  name: string;
  default_currency: string;
  role: string;
};

type NetworkProfile = {
  organization_id: string;
  public_name: string;
  about: string;
  country_code: string;
  district: string;
  city: string;
  operating_areas: string[];
  is_published: boolean;
  accepts_demand: boolean;
};

type Product = {
  id: string;
  organization_id: string;
  name: string;
  category: string | null;
  unit: string;
  selling_price: number;
};

type SupplyListing = {
  id: string;
  organization_id: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_unit: string;
  available_quantity: number;
  minimum_order_quantity: number;
  asking_price: number;
  currency: string;
  lead_time_days: number;
  is_active: boolean;
};

type DemandRequest = {
  id: string;
  title: string;
  description: string;
  category: string;
  quantity: number;
  unit: string;
  max_unit_price: number | null;
  currency: string;
  country_code: string;
  district: string;
  city: string;
  needed_by: string | null;
  status: "open" | "closed";
  created_at: string;
};


type NetworkNotification = {
  id: string;
  event_type: "demand_matched" | "supplier_quotation_received" | "trade_agreement_update";
  title: string;
  message: string;
  demand_id: string;
  match_id: string | null;
  offer_id: string | null;
  trade_agreement_id: string | null;
  read_at: string | null;
  created_at: string;
};

type TradeAgreement = {
  id: string;
  agreement_number: string;
  order_number: string | null;
  demand_id: string;
  demand_match_id: string;
  offer_id: string;
  listing_id: string;
  supplier_organization_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit: string;
  unit_price: number;
  currency: string;
  lead_time_days: number;
  status: "awaiting_supplier" | "awaiting_buyer" | "confirmed" | "dispatched" | "completed" | "supplier_declined" | "buyer_cancelled" | "supplier_cancelled";
  buyer_note: string;
  supplier_note: string;
  created_at: string;
  updated_at: string;
  supplier_responded_at: string | null;
  buyer_confirmed_at: string | null;
  dispatched_at: string | null;
  received_at: string | null;
};

type SupplierOffer = {
  id: string;
  demand_match_id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  offered_quantity: number;
  unit_price: number;
  currency: string;
  lead_time_days: number;
  notes: string;
  status: "sent" | "withdrawn";
  created_at: string;
};

export type BuyerMatchCard = {
  id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  match_score: number;
  match_reasons: string[];
  product_name: string;
  product_category: string;
  product_unit: string;
  available_quantity: number;
  minimum_order_quantity: number;
  asking_price: number;
  currency: string;
  lead_time_days: number;
  business_name: string;
  city: string;
  district: string;
  about: string;
  offer: SupplierOffer | null;
  agreement: TradeAgreement | null;
};

export type SupplierDemandCard = {
  match_id: string;
  organization_id: string;
  listing_id: string;
  product_name: string;
  product_unit: string;
  available_quantity: number;
  minimum_order_quantity: number;
  asking_price: number;
  currency: string;
  match_score: number;
  match_reasons: string[];
  demand: DemandRequest;
  offer: SupplierOffer | null;
  agreement: TradeAgreement | null;
  can_submit: boolean;
  can_manage: boolean;
};

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(Number(value));
  } catch {
    return currency + " " + Number(value).toLocaleString("en-UG");
  }
}

function dateLabel(value: string | null): string {
  if (!value) return "Flexible";
  const parsed = new Date(value + "T00:00:00");
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

function isManager(role: string): boolean {
  return ["owner", "admin", "manager"].includes(role);
}

function tradeStatusLabel(status: TradeAgreement["status"]): string {
  switch (status) {
    case "awaiting_supplier": return "Waiting for supplier approval";
    case "awaiting_buyer": return "Supplier accepted — buyer confirmation needed";
    case "confirmed": return "Order agreement confirmed";
    case "dispatched": return "Goods marked as dispatched";
    case "completed": return "Receipt confirmed — agreement completed";
    case "supplier_declined": return "Supplier declined";
    case "buyer_cancelled": return "Buyer cancelled";
    case "supplier_cancelled": return "Supplier cancelled";
  }
}

function tradeStatusHelp(status: TradeAgreement["status"]): string {
  switch (status) {
    case "awaiting_supplier": return "Your selection has been sent to the supplier. Stock is not reserved until the supplier accepts.";
    case "awaiting_buyer": return "The supplier accepted and XiAV is holding the quoted quantity. Confirm the agreement to proceed.";
    case "confirmed": return "Both sides approved this agreement. The quoted stock remains reserved while the supplier prepares the goods.";
    case "dispatched": return "The supplier marked the goods as dispatched. Confirm receipt only after the goods physically arrive.";
    case "completed": return "You confirmed physical receipt. XiAV recorded the sale against the supplier's inventory ledger. Payment is not tracked here.";
    case "supplier_declined": return "This supplier did not accept. You can select another quotation.";
    case "buyer_cancelled": return "This selection was cancelled. You can consider another supplier quotation.";
    case "supplier_cancelled": return "The supplier cancelled before dispatch. You can select another quotation.";
  }
}

export function BusinessNetworkPanel({
  workspaces,
  profiles,
  products,
  listings,
  demands,
  buyerMatches,
  supplierDemands,
  notifications,
  saved,
  error,
  focusedDemandId,
}: {
  workspaces: Workspace[];
  profiles: NetworkProfile[];
  products: Product[];
  listings: SupplyListing[];
  demands: DemandRequest[];
  buyerMatches: BuyerMatchCard[];
  supplierDemands: SupplierDemandCard[];
  notifications: NetworkNotification[];
  saved?: string;
  error?: string;
  focusedDemandId?: string;
}) {
  const profileByWorkspace = new Map(profiles.map((profile) => [profile.organization_id, profile]));
  const listingByProduct = new Map(listings.map((listing) => [listing.organization_id + ":" + listing.product_id, listing]));
  const errorMessage = error === "workspace-access"
    ? "You do not have access to update that business."
    : error === "role"
      ? "Your workspace role cannot publish supply or submit quotations."
      : error === "profile-details"
        ? "Check the business name and location details."
        : error === "listing-details"
          ? "Check the available quantity, minimum order, price and lead time."
          : error === "listing-stock"
            ? "You cannot list more than the stock recorded in Inventory. Record stock received first, or lower the supply quantity."
            : error === "demand-details"
              ? "Check the demand description, quantity, unit, currency and delivery location."
              : error === "offer-quantity"
                ? "The offer quantity cannot exceed the amount listed as available."
                : error === "offer-minimum"
                  ? "Your quotation must meet the supplier's minimum order quantity."
                  : error === "offer-exists"
                    ? "A quotation has already been submitted for this match."
                    : error === "trade-stock"
                      ? "The supplier no longer has enough unreserved stock for this agreement. Ask them to review Inventory before accepting."
                      : error === "trade-already-selected"
                        ? "Another quotation has already been selected for this buyer request. Cancel or complete that agreement before selecting another."
                        : error === "trade-state"
                          ? "This agreement has already changed. Refresh the Trade Network and review its latest status."
                          : error === "trade-role"
                            ? "Only a business owner, admin or manager can approve a trade agreement or mark dispatch."
                            : error === "trade-unavailable"
                              ? "This supplier is paused or the listed supply is no longer active."
                              : error === "trade-offer-unavailable"
                                ? "That quotation is no longer available."
                                : error === "trade-cancel-state"
                                  ? "This agreement can no longer be cancelled at its current stage."
                                  : error === "trade-buyer-only"
                                    ? "Only the buyer who posted this need can perform that action."
                                    : error === "trade-id"
                                      ? "XiAV could not identify that agreement. Refresh and try again."
                                      : error === "trade-note"
                                        ? "The note must be 500 characters or fewer."
                                        : error
                                          ? "XiAV could not save that information. Check the details and try again."
                                          : null;

  return (
    <section className="module-page network-page">
      <div className="module-page-heading network-hero">
        <div>
          <p className="eyebrow">XIAV TRADE NETWORK</p>
          <h1>Connect needs to supply.</h1>
          <p className="muted">
            Customers describe what they need. XiAV automatically searches published business supply,
            ranks suitable matches and brings the requests to the right suppliers.
          </p>
        </div>
        <div className="network-live-indicator"><i /> Matching engine active</div>
      </div>

      {saved === "profile" && <p className="inline-notice success-notice">Business network profile saved.</p>}
      {saved === "listing" && <p className="inline-notice success-notice">Supply listing saved. It can now be matched when the business profile is published.</p>}
      {saved === "offer" && <p className="inline-notice success-notice">Your quotation has been sent to the customer inside XiAV.</p>}
      {saved === "trade-selected" && <p className="inline-notice success-notice">You selected the quotation. The supplier has been asked to approve it; stock is not reserved yet.</p>}
      {saved === "trade-accepted" && <p className="inline-notice success-notice">You accepted the buyer's quotation. XiAV reserved the agreed quantity while the buyer reviews the agreement.</p>}
      {saved === "trade-declined" && <p className="inline-notice success-notice">You declined the quotation. The buyer has been notified.</p>}
      {saved === "trade-confirmed" && <p className="inline-notice success-notice">The agreement is confirmed by both sides. The supplier can now dispatch the goods.</p>}
      {saved === "trade-dispatched" && <p className="inline-notice success-notice">Dispatch was recorded. The buyer has been asked to confirm physical receipt.</p>}
      {saved === "trade-completed" && <p className="inline-notice success-notice">Receipt confirmed. XiAV recorded the stock deduction in the supplier's inventory ledger.</p>}
      {saved === "trade-cancelled" && <p className="inline-notice success-notice">The agreement was cancelled and any stock reservation was released.</p>}
      {focusedDemandId && <p className="inline-notice success-notice">Your need was submitted. XiAV has searched the published supply network below.</p>}
      {errorMessage && <p className="inline-notice error-notice" role="alert">{errorMessage}</p>}

      <div className="network-intro-grid">
        <article><span>01</span><strong>Describe a need</strong><p>Tell XiAV the product, quantity, budget and delivery location.</p></article>
        <article><span>02</span><strong>Automatic matching</strong><p>XiAV ranks opted-in suppliers using product, stock, price and location signals.</p></article>
        <article><span>03</span><strong>Compare offers</strong><p>Suppliers respond with quotations. Customers compare before making a decision.</p></article>
      </div>

      <section className="network-section network-notifications" id="notifications">
        <div className="network-section-heading">
          <div>
            <p className="eyebrow">LIVE NETWORK ACTIVITY</p>
            <h2>Notifications</h2>
            <p className="muted">XiAV alerts suppliers when a customer need matches their supply and alerts buyers when a quotation arrives.</p>
          </div>
          <span className="network-count">{notifications.filter((item) => !item.read_at).length} new</span>
        </div>
        {notifications.length === 0 ? (
          <div className="network-empty">
            <strong>No network notifications yet</strong>
            <p>When a customer need matches your business or a supplier sends you a quotation, XiAV will show the update here.</p>
          </div>
        ) : (
          <div className="network-notification-list">
            {notifications.map((notification) => {
              const destination = notification.trade_agreement_id
                ? "/dashboard/network#trade-" + notification.trade_agreement_id
                : notification.event_type === "demand_matched"
                  ? "/dashboard/network#supplier-requests"
                  : "/dashboard/network#demand-" + notification.demand_id;
              return (
                <article className={notification.read_at ? "network-notification-card" : "network-notification-card network-notification-unread"} key={notification.id}>
                  <div className="network-notification-copy">
                    <div className="network-notification-meta">
                      <span className={notification.read_at ? "network-status" : "network-status network-status-open"}>{notification.read_at ? "Read" : "New"}</span>
                      <time dateTime={notification.created_at}>{new Date(notification.created_at).toLocaleString("en-UG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
                    </div>
                    <strong>{notification.title}</strong>
                    <p>{notification.message}</p>
                    <Link href={destination}>Open in Trade Network <span aria-hidden="true">→</span></Link>
                  </div>
                  {!notification.read_at && (
                    <form action={markNetworkNotificationRead}>
                      <input type="hidden" name="notification_id" value={notification.id} />
                      <button className="button button-secondary" type="submit">Mark read</button>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="network-section network-demand-section">
        <div className="network-section-heading">
          <div>
            <p className="eyebrow">BUYER SIDE</p>
            <h2>Tell XiAV what you need</h2>
            <p className="muted">Post a requirement and the matching engine will find suitable businesses automatically.</p>
          </div>
        </div>
        <form action={createDemandRequest} className="network-form network-demand-form">
          <label className="field">
            What are you looking for?
            <input name="title" required minLength={3} maxLength={160} placeholder="e.g. 5 tonnes of dry maize grain" />
          </label>
          <div className="network-fields-grid">
            <label className="field">
              Product category
              <input name="category" maxLength={100} placeholder="e.g. Grains, agricultural produce" />
            </label>
            <label className="field">
              Quantity needed
              <input name="quantity" type="number" min="0.001" step="0.001" max="100000000" required placeholder="e.g. 5" />
            </label>
            <label className="field">
              Unit
              <input name="unit" required maxLength={24} placeholder="Use the supplier's exact unit: kg, bags, cartons..." />
              <span className="field-help">XiAV compares units exactly in this first version. For example, use “bags” if the supplier lists bags.</span>
            </label>
            <label className="field">
              Maximum price per unit (optional)
              <input name="max_unit_price" type="number" min="0" step="0.01" placeholder="Leave blank for no price limit" />
            </label>
            <label className="field">
              Currency
              <select name="currency" defaultValue="UGX">
                <option value="UGX">UGX — Ugandan shilling</option>
                <option value="KES">KES — Kenyan shilling</option>
                <option value="TZS">TZS — Tanzanian shilling</option>
                <option value="RWF">RWF — Rwandan franc</option>
                <option value="USD">USD — US dollar</option>
              </select>
            </label>
            <label className="field">
              Country
              <select name="country_code" defaultValue="UG">
                <option value="UG">Uganda</option>
                <option value="KE">Kenya</option>
                <option value="TZ">Tanzania</option>
                <option value="RW">Rwanda</option>
                <option value="BI">Burundi</option>
                <option value="SS">South Sudan</option>
              </select>
            </label>
            <label className="field">
              District / region
              <input name="district" required minLength={2} maxLength={100} placeholder="e.g. Wakiso" />
            </label>
            <label className="field">
              City / town
              <input name="city" required minLength={2} maxLength={100} placeholder="e.g. Kampala" />
            </label>
            <label className="field">
              Needed by
              <input name="needed_by" type="date" />
            </label>
          </div>
          <label className="field">
            More details (optional)
            <textarea name="description" rows={3} maxLength={1200} placeholder="Quality, packaging, preferred delivery, or other important requirements." />
          </label>
          <div className="network-form-footer">
            <p>XiAV shares your requirement with matched, opted-in businesses. Your email and phone number are not shown to suppliers in this stage.</p>
            <button className="button button-primary" type="submit">Find matching businesses <span aria-hidden="true">→</span></button>
          </div>
        </form>
      </section>

      <section className="network-section">
        <div className="network-section-heading">
          <div>
            <p className="eyebrow">YOUR REQUESTS</p>
            <h2>Supplier matches</h2>
            <p className="muted">The best matches are ranked first. Ask for quotations by reviewing the offers from each supplier.</p>
          </div>
          <span className="network-count">{demands.length} requests</span>
        </div>
        {demands.length === 0 ? (
          <div className="network-empty">
            <strong>No customer needs posted yet</strong>
            <p>Use the form above to tell XiAV what you need. Your matches will appear here.</p>
          </div>
        ) : (
          <div className="network-demand-list">
            {demands.map((demand) => {
              const matches = buyerMatches.filter((match) => match.demand_id === demand.id);
              return (
                <article className="network-demand-card" key={demand.id} id={"demand-" + demand.id}>
                  <div className="network-demand-card-heading">
                    <div>
                      <span className={demand.status === "open" ? "network-status network-status-open" : "network-status"}>{demand.status === "open" ? "Open request" : "Closed"}</span>
                      <h3>{demand.title}</h3>
                      <p>{Number(demand.quantity).toLocaleString("en-UG")} {demand.unit} · {demand.city}, {demand.district} · Needed by {dateLabel(demand.needed_by)}</p>
                    </div>
                    <span className="network-count">{matches.length} matches</span>
                  </div>
                  {demand.description && <p className="network-demand-description">{demand.description}</p>}
                  {matches.length === 0 ? (
                    <div className="network-empty network-empty-inline">
                      <strong>No suitable supplier found yet</strong>
                      <p>Try a broader product description or nearby delivery location. More businesses can publish supply as the network grows.</p>
                    </div>
                  ) : (
                    <div className="network-match-list">
                      {matches.map((match) => (
                        <article className="network-match-card" key={match.id}>
                          <div className="network-match-top">
                            <div>
                              <span className="eyebrow">MATCHED BUSINESS</span>
                              <h4>{match.business_name}</h4>
                              <p>{match.city}, {match.district}</p>
                            </div>
                            <div className="network-match-score">
                              <strong>{match.match_score}%</strong>
                              <span>match score</span>
                            </div>
                          </div>
                          <div className="network-match-product">
                            <div><strong>{match.product_name}</strong><span>{match.product_category || "General supply"} · {match.product_unit}</span></div>
                            <div><strong>{money(match.asking_price, match.currency)}</strong><span>listed price per unit</span></div>
                          </div>
                          <div className="network-match-facts">
                            <span>Available: {Number(match.available_quantity).toLocaleString("en-UG")} {match.product_unit}</span>
                            <span>Minimum order: {Number(match.minimum_order_quantity).toLocaleString("en-UG")} {match.product_unit}</span>
                            <span>Lead time: {match.lead_time_days} days</span>
                          </div>
                          <div className="network-reason-list">
                            {match.match_reasons.map((reason) => <span key={reason}>{reason}</span>)}
                          </div>
                          {match.about && <p className="network-business-about">{match.about}</p>}
                          {match.offer ? (
                            <div className="network-offer-card">
                              <strong>{match.offer.status === "sent" ? "Quotation received" : "Quotation withdrawn"}</strong>
                              <p>{Number(match.offer.offered_quantity).toLocaleString("en-UG")} {match.product_unit} at {money(match.offer.unit_price, match.offer.currency)} per unit · {match.offer.lead_time_days} days</p>
                              {match.offer.notes && <p>{match.offer.notes}</p>}
                              {match.agreement ? (
                                <div className="network-trade-panel" id={"trade-" + match.agreement.id}>
                                  <div className="network-trade-heading">
                                    <strong>{match.agreement.agreement_number}</strong>
                                    <span className="network-status network-status-open">{tradeStatusLabel(match.agreement.status)}</span>
                                  </div>
                                  <p>{tradeStatusHelp(match.agreement.status)}</p>
                                  {match.agreement.order_number && (
                                    <div className="network-order-reference">
                                      <strong>Supplier Orders register: {match.agreement.order_number}</strong>
                                      <span>The sales order is confirmed. Payment is tracked separately in the supplier workspace.</span>
                                    </div>
                                  )}
                                  {match.agreement.status === "awaiting_buyer" && (
                                    <div className="network-trade-actions">
                                      <form action={confirmTradeAgreement}>
                                        <input type="hidden" name="agreement_id" value={match.agreement.id} />
                                        <button className="button button-primary" type="submit">Confirm order agreement</button>
                                      </form>
                                      <form action={cancelTradeAgreement}>
                                        <input type="hidden" name="agreement_id" value={match.agreement.id} />
                                        <button className="button button-secondary" type="submit">Cancel selection</button>
                                      </form>
                                    </div>
                                  )}
                                  {match.agreement.status === "awaiting_supplier" && (
                                    <form action={cancelTradeAgreement} className="network-trade-actions">
                                      <input type="hidden" name="agreement_id" value={match.agreement.id} />
                                      <button className="button button-secondary" type="submit">Cancel selection</button>
                                    </form>
                                  )}
                                  {match.agreement.status === "dispatched" && (
                                    <form action={confirmTradeReceipt} className="network-trade-actions">
                                      <input type="hidden" name="agreement_id" value={match.agreement.id} />
                                      <button className="button button-primary" type="submit">Confirm goods received</button>
                                    </form>
                                  )}
                                  {match.agreement.status === "confirmed" && (
                                    <p className="network-waiting-note">Waiting for the supplier to mark dispatch.</p>
                                  )}
                                  {match.agreement.status === "completed" && (
                                    <p className="network-waiting-note">Completed on {match.agreement.received_at ? new Date(match.agreement.received_at).toLocaleDateString("en-UG") : "the recorded receipt date"}.</p>
                                  )}
                                </div>
                              ) : match.offer.status === "sent" && demand.status === "open" ? (
                                <form action={selectTradeOffer} className="network-trade-select">
                                  <input type="hidden" name="offer_id" value={match.offer.id} />
                                  <p>Selecting asks this supplier to approve the quotation. It does not move money or create an immediate order.</p>
                                  <button className="button button-primary" type="submit">Select this quotation</button>
                                </form>
                              ) : null}
                            </div>
                          ) : (
                            <p className="network-waiting-note">This business has been matched. Its team can review your request and send a quotation here.</p>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="network-section">
        <div className="network-section-heading">
          <div>
            <p className="eyebrow">SUPPLIER SIDE</p>
            <h2>Register your business supply</h2>
            <p className="muted">Publish your business location and the products you can supply. XiAV will find relevant customer demand.</p>
          </div>
        </div>
        {workspaces.length === 0 ? (
          <div className="network-empty">
            <strong>Create a business workspace first</strong>
            <p>Set up your business, add products and then publish its network profile.</p>
            <Link href="/dashboard">Open business dashboard →</Link>
          </div>
        ) : (
          <div className="network-business-list">
            {workspaces.map((workspace) => {
              const profile = profileByWorkspace.get(workspace.id);
              const workspaceProducts = products.filter((product) => product.organization_id === workspace.id).slice(0, 30);
              const canManage = isManager(workspace.role);
              return (
                <article className="network-business-card" key={workspace.id}>
                  <div className="network-business-card-heading">
                    <div><span className="eyebrow">YOUR BUSINESS</span><h3>{workspace.name}</h3></div>
                    <span className={profile?.is_published ? "network-status network-status-open" : "network-status"}>
                      {profile?.is_published ? "Discoverable" : "Not published"}
                    </span>
                  </div>
                  {canManage ? (
                    <form action={saveBusinessNetworkProfile} className="network-form">
                      <input type="hidden" name="organization_id" value={workspace.id} />
                      <div className="network-fields-grid">
                        <label className="field">Public business name
                          <input name="public_name" required minLength={2} maxLength={120} defaultValue={profile?.public_name ?? workspace.name} />
                        </label>
                        <label className="field">Country code
                          <select name="country_code" defaultValue={profile?.country_code ?? "UG"}>
                            <option value="UG">Uganda</option><option value="KE">Kenya</option><option value="TZ">Tanzania</option><option value="RW">Rwanda</option><option value="BI">Burundi</option><option value="SS">South Sudan</option>
                          </select>
                        </label>
                        <label className="field">District / region
                          <input name="district" required minLength={2} maxLength={100} defaultValue={profile?.district ?? ""} placeholder="e.g. Wakiso" />
                        </label>
                        <label className="field">City / town
                          <input name="city" required minLength={2} maxLength={100} defaultValue={profile?.city ?? ""} placeholder="e.g. Kampala" />
                        </label>
                      </div>
                      <label className="field">About this business
                        <textarea name="about" rows={2} maxLength={700} defaultValue={profile?.about ?? ""} placeholder="What do you supply? What makes your business reliable?" />
                      </label>
                      <label className="field">Other operating areas
                        <input name="operating_areas" defaultValue={(profile?.operating_areas ?? []).join(", ")} placeholder="e.g. Mukono, Entebbe, Jinja" />
                      </label>
                      <div className="network-fields-grid">
                        <label className="field">Network visibility
                          <select name="is_published" defaultValue={profile?.is_published ? "true" : "false"}>
                            <option value="false">Private — not discoverable</option>
                            <option value="true">Published — allow XiAV to match my supply</option>
                          </select>
                        </label>
                        <label className="field">Customer demand
                          <select name="accepts_demand" defaultValue={profile?.accepts_demand === false ? "false" : "true"}>
                            <option value="true">Accept matched customer requests</option>
                            <option value="false">Pause new demand matches</option>
                          </select>
                        </label>
                      </div>
                      <div className="network-form-footer"><p>Your business is visible to signed-in XiAV network users only when published. New buyer needs will be matched when you publish or update supply.</p><button className="button button-primary" type="submit">Save network profile</button></div>
                    </form>
                  ) : (
                    <p className="network-waiting-note">Your role is {workspace.role}. Ask a business owner, admin or manager to manage network supply.</p>
                  )}

                  <div className="network-product-list">
                    <div className="network-section-heading"><div><p className="eyebrow">SUPPLY LISTINGS</p><h4>Products this business can supply</h4><p className="muted">Active supply cannot exceed the quantity recorded in Inventory. XiAV pauses an active listing automatically if recorded stock reaches zero.</p></div></div>
                    {workspaceProducts.length === 0 ? (
                      <div className="network-empty"><p>Add active products in Inventory before publishing supply.</p><Link href="/dashboard/inventory">Open Inventory →</Link></div>
                    ) : (
                      workspaceProducts.map((product) => {
                        const listing = listingByProduct.get(workspace.id + ":" + product.id);
                        return (
                          <form action={saveSupplyListing} className="network-listing-form" key={product.id}>
                            <input type="hidden" name="organization_id" value={workspace.id} />
                            <input type="hidden" name="product_id" value={product.id} />
                            <div className="network-listing-title"><strong>{product.name}</strong><span>{product.category || "Uncategorised"} · {product.unit}</span></div>
                            <div className="network-fields-grid network-listing-fields">
                              <label className="field">Available quantity ({product.unit})
                                <input name="available_quantity" type="number" min="0.001" step="0.001" required defaultValue={listing?.available_quantity ?? ""} />
                                <span className="field-help">Enter no more than the current stock recorded in Inventory.</span>
                              </label>
                              <label className="field">Minimum order
                                <input name="minimum_order_quantity" type="number" min="0.001" step="0.001" required defaultValue={listing?.minimum_order_quantity ?? "1"} />
                              </label>
                              <label className="field">Price per unit ({workspace.default_currency})
                                <input name="asking_price" type="number" min="0" step="0.01" required defaultValue={listing?.asking_price ?? product.selling_price} />
                              </label>
                              <label className="field">Lead time (days)
                                <input name="lead_time_days" type="number" min="0" max="365" step="1" defaultValue={listing?.lead_time_days ?? 0} />
                              </label>
                            </div>
                            <div className="network-form-footer">
                              <span className={listing?.is_active ? "network-status network-status-open" : "network-status"}>{listing?.is_active ? "Active supply" : "Not listed / paused"}</span>
                              <select className="network-inline-select" name="is_active" defaultValue={listing?.is_active === false ? "false" : "true"} aria-label="Supply listing status"><option value="true">Active</option><option value="false">Paused</option></select>
                              <button className="button button-secondary" type="submit" disabled={!canManage}>Save supply listing</button>
                            </div>
                          </form>
                        );
                      })
                    )}
                    {products.filter((product) => product.organization_id === workspace.id).length > 30 && <p className="network-waiting-note">Showing the first 30 active products. Add or update products in Inventory.</p>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="network-section">
        <div className="network-section-heading">
          <div>
            <p className="eyebrow">MATCHED CUSTOMER DEMAND</p>
            <h2 id="supplier-requests">Requests for your business</h2>
            <p className="muted">XiAV sends a demand card to a business only when its published supply is matched. Customer contact details stay private at this stage.</p>
          </div>
          <span className="network-count">{supplierDemands.length} matched requests</span>
        </div>
        {supplierDemands.length === 0 ? (
          <div className="network-empty">
            <strong>No matched demand yet</strong>
            <p>Publish a business profile and active supply listings. XiAV will place relevant customer needs here automatically.</p>
          </div>
        ) : (
          <div className="network-supplier-inbox">
            {supplierDemands.map((entry) => (
              <article className="network-supplier-demand-card" key={entry.match_id}>
                <div className="network-match-top">
                  <div><span className="eyebrow">CUSTOMER NEED MATCHED TO YOUR SUPPLY</span><h3>{entry.demand.title}</h3><p>{entry.demand.city}, {entry.demand.district} · Needed by {dateLabel(entry.demand.needed_by)}</p></div>
                  <div className="network-match-score"><strong>{entry.match_score}%</strong><span>match score</span></div>
                </div>
                <div className="network-match-product">
                  <div><strong>{entry.product_name}</strong><span>Your listed supply</span></div>
                  <div><strong>{Number(entry.demand.quantity).toLocaleString("en-UG")} {entry.demand.unit}</strong><span>customer quantity</span></div>
                </div>
                {entry.demand.description && <p className="network-demand-description">{entry.demand.description}</p>}
                <div className="network-reason-list">{entry.match_reasons.map((reason) => <span key={reason}>{reason}</span>)}</div>
                {entry.agreement ? (
                  <div className="network-trade-panel" id={"trade-" + entry.agreement.id}>
                    <div className="network-trade-heading">
                      <strong>{entry.agreement.agreement_number}</strong>
                      <span className="network-status network-status-open">{tradeStatusLabel(entry.agreement.status)}</span>
                    </div>
                    <p>{Number(entry.agreement.quantity).toLocaleString("en-UG")} {entry.agreement.unit} of {entry.agreement.product_name_snapshot} at {money(entry.agreement.unit_price, entry.agreement.currency)} per unit · {entry.agreement.lead_time_days} days.</p>
                    <p>{tradeStatusHelp(entry.agreement.status)}</p>
                    {entry.agreement.order_number && (
                      <div className="network-order-reference">
                        <strong>Sales order created: {entry.agreement.order_number}</strong>
                        <span>It appears in your Orders register. Payment remains a separate business record.</span>
                        <Link href="/dashboard/orders">Open Orders →</Link>
                      </div>
                    )}
                    {entry.agreement.status === "awaiting_supplier" && (
                      <>
                        <form action={respondToTradeAgreement} className="network-trade-form">
                          <input type="hidden" name="agreement_id" value={entry.agreement.id} />
                          <input type="hidden" name="accept" value="true" />
                          <label className="field">Supplier note (optional)
                            <input name="note" maxLength={500} placeholder="Confirm quality, packaging or preparation details." />
                          </label>
                          <button className="button button-primary" type="submit" disabled={!entry.can_manage}>Accept quotation and reserve stock</button>
                        </form>
                        <form action={respondToTradeAgreement} className="network-trade-actions">
                          <input type="hidden" name="agreement_id" value={entry.agreement.id} />
                          <input type="hidden" name="accept" value="false" />
                          <button className="button button-secondary" type="submit" disabled={!entry.can_manage}>Decline quotation</button>
                        </form>
                        {!entry.can_manage && <p className="network-waiting-note">Only a business owner, admin or manager can approve this request.</p>}
                      </>
                    )}
                    {entry.agreement.status === "awaiting_buyer" && (
                      <>
                        <p className="network-waiting-note">XiAV is holding {Number(entry.agreement.quantity).toLocaleString("en-UG")} {entry.agreement.unit} while the buyer confirms. The stock ledger has not been deducted.</p>
                        <form action={cancelTradeAgreement} className="network-trade-actions">
                          <input type="hidden" name="agreement_id" value={entry.agreement.id} />
                          <input type="hidden" name="note" value="Supplier cannot proceed with the accepted quotation." />
                          <button className="button button-secondary" type="submit" disabled={!entry.can_manage}>Cancel acceptance and release reservation</button>
                        </form>
                      </>
                    )}
                    {entry.agreement.status === "confirmed" && (
                      <form action={dispatchTradeAgreement} className="network-trade-actions">
                        <input type="hidden" name="agreement_id" value={entry.agreement.id} />
                        <button className="button button-primary" type="submit" disabled={!entry.can_manage}>Mark goods as dispatched</button>
                        {!entry.can_manage && <p className="network-waiting-note">Only a business owner, admin or manager can mark dispatch.</p>}
                      </form>
                    )}
                    {entry.agreement.status === "dispatched" && <p className="network-waiting-note">Waiting for the buyer to confirm physical receipt. Stock remains reserved until receipt is confirmed.</p>}
                    {entry.agreement.status === "completed" && <p className="network-waiting-note">Receipt confirmed; XiAV has deducted the completed quantity from your inventory.</p>}
                  </div>
                ) : entry.offer ? (
                  <div className="network-offer-card"><strong>Quotation submitted</strong><p>{Number(entry.offer.offered_quantity).toLocaleString("en-UG")} {entry.product_unit} at {money(entry.offer.unit_price, entry.offer.currency)} per unit · {entry.offer.lead_time_days} days</p><p>The buyer has not selected this quotation yet.</p></div>
                ) : (
                  <form action={submitSupplierOffer} className="network-form network-offer-form">
                    <input type="hidden" name="organization_id" value={entry.organization_id} />
                    <input type="hidden" name="demand_match_id" value={entry.match_id} />
                    <div className="network-fields-grid">
                      <label className="field">Quantity you can offer
                        <input name="offered_quantity" type="number" min={entry.minimum_order_quantity} step="0.001" max={entry.available_quantity} defaultValue={Math.max(Number(entry.minimum_order_quantity), Math.min(Number(entry.demand.quantity), Number(entry.available_quantity)))} required />
                      </label>
                      <label className="field">Your quoted price per unit ({entry.currency})
                        <input name="unit_price" type="number" min="0" step="0.01" defaultValue={entry.asking_price} required />
                      </label>
                      <label className="field">Delivery / preparation time (days)
                        <input name="lead_time_days" type="number" min="0" max="365" defaultValue={0} />
                      </label>
                      <label className="field">Quotation note
                        <input name="notes" maxLength={1000} placeholder="Quality, packaging, delivery details..." />
                      </label>
                    </div>
                    <div className="network-form-footer"><p>This is a quotation, not a confirmed order or payment.</p><button className="button button-primary" type="submit" disabled={!entry.can_submit}>Send quotation</button></div>
                    {!entry.can_submit && <p className="network-waiting-note">Your workspace role can view this request but cannot submit quotations.</p>}
                  </form>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="module-helper network-disclaimer">
        Matching currently uses product/category similarity, exact unit and currency, stock-ledger-backed availability, minimum order, price and location signals — not a trained AI model. A trade agreement needs buyer selection, supplier approval and buyer confirmation. Stock is reserved after supplier acceptance and deducted only after buyer-confirmed receipt. Payments, mobile-money collection and courier booking remain external; XiAV does not move money or arrange transport.
      </p>
    </section>
  );
}
