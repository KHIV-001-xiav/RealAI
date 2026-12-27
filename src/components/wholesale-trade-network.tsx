import { formatMoney } from "@/lib/money/currency";
import {
  confirmTradeAgreement,
  confirmTradeReceipt,
  dispatchTradeAgreement,
  postBuyerDemand,
  respondTradeAgreement,
  saveNetworkProfile,
  saveSupplyListing,
  selectTradeOffer,
  sendSupplierOffer,
} from "@/app/dashboard/trade-network-actions";

type Workspace = {
  id: string;
  name: string;
  default_currency: string;
  role: string;
};

type Product = {
  id: string;
  organization_id: string;
  name: string;
  sku: string;
  category: string | null;
  unit: string;
  quantity: number;
  currency: string;
};

type Profile = {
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

type Listing = {
  id: string;
  organization_id: string;
  product_id: string;
  available_quantity: number | string;
  minimum_order_quantity: number | string;
  asking_price: number | string;
  currency: string;
  lead_time_days: number;
  is_active: boolean;
  product_name: string;
  product_category: string;
  product_unit: string;
};

type Demand = {
  id: string;
  title: string;
  description: string;
  category: string;
  quantity: number | string;
  unit: string;
  max_unit_price: number | string | null;
  currency: string;
  district: string;
  city: string;
  needed_by: string | null;
  status: string;
  created_at: string;
};

type Match = {
  id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  match_score: number;
  match_reasons: string[];
};

type SupplierOffer = {
  id: string;
  demand_match_id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  offered_quantity: number | string;
  unit_price: number | string;
  currency: string;
  lead_time_days: number;
  notes: string;
  status: string;
  created_at: string;
};

type Agreement = {
  id: string;
  agreement_number: string;
  demand_id: string;
  demand_match_id: string;
  offer_id: string;
  supplier_organization_id: string;
  product_name_snapshot: string;
  quantity: number | string;
  unit: string;
  unit_price: number | string;
  currency: string;
  lead_time_days: number;
  status: string;
  buyer_note: string;
  supplier_note: string;
  created_at: string;
};

const canManage = (role: string) => ["owner", "admin", "manager"].includes(role);
const numberLabel = (value: number | string) => Number(value).toLocaleString("en-UG", { maximumFractionDigits: 3 });
const money = (value: number | string, currency: string) => formatMoney(Number(value) || 0, currency);
const dateLabel = (value: string | null) => {
  if (!value) return "Not specified";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
};

const savedMessages: Record<string, string> = {
  profile: "Supplier profile saved.",
  listing: "Supply listing saved. Matching buyers can now discover it.",
  demand: "Your buyer request was posted and matching has started.",
  offer: "Quotation sent to the buyer. It is not an accepted order.",
  selected: "Quotation selected. The supplier must respond before you confirm the agreement.",
  "supplier-accepted": "Supplier accepted. The buyer can now review and confirm the agreement.",
  "supplier-declined": "Supplier declined the agreement.",
  "buyer-confirmed": "Agreement confirmed. A confirmed, unpaid supplier order was created.",
  dispatched: "Supplier marked the goods as dispatched.",
  received: "Receipt confirmed. The agreed quantity was deducted from the supplier's stock ledger.",
};

const errorMessages: Record<string, string> = {
  "not-configured": "XiAV is not connected to its business database.",
  "invalid-workspace": "Choose a valid business workspace.",
  "workspace-access": "You do not have access to that business workspace.",
  "workspace-archived": "That workspace is archived.",
  role: "Your workspace role does not allow this action. An owner, admin or manager is required.",
  "invalid-profile": "Check the public business name, district, city and description.",
  "profile-save": "XiAV could not save this supplier profile.",
  "invalid-listing": "Check the quantity, minimum order, asking price and lead time.",
  "product-unavailable": "That product is not active in the selected workspace.",
  "publish-profile-first": "Publish your supplier profile and enable buyer requests before activating supply.",
  "stock-unavailable": "XiAV could not verify the stock ledger. Try again before publishing supply.",
  "quantity-exceeds-stock": "The listed quantity cannot exceed your recorded inventory. Record received stock first.",
  "listing-save": "XiAV could not save this supply listing.",
  "invalid-demand": "Check the product, quantity, unit, district and city in your buyer request.",
  "demand-save": "XiAV could not post this buyer request.",
  "invalid-offer": "Check the quotation amount, price and lead time.",
  "match-unavailable": "This supplier match is no longer available.",
  "listing-unavailable": "This supply listing is no longer active.",
  "demand-closed": "This buyer request is no longer open.",
  "invalid-offer-quantity": "The quoted quantity is outside the listing's minimum or available quantity.",
  "offer-exists": "A quotation has already been sent for this buyer request.",
  "offer-send": "XiAV could not send this quotation.",
  "offer-select": "This quotation can no longer be selected. Refresh and review its status.",
  "demand-already-selected": "A quotation has already been selected for this buyer request.",
  "invalid-agreement": "This trade agreement reference is invalid.",
  "agreement-response": "XiAV could not record the supplier's response.",
  "agreement-confirm": "XiAV could not confirm this trade agreement.",
  "agreement-dispatch": "XiAV could not mark this agreement as dispatched.",
  "receipt-confirm": "XiAV could not confirm receipt. Check the agreement status and reserved stock.",
};

export function WholesaleTradeNetwork({
  workspaces,
  products,
  profiles,
  listings,
  matches,
  matchedDemands,
  supplierOffers,
  buyerDemands,
  agreements,
  stockLoadFailed,
  loadError,
  saved,
  error,
}: {
  workspaces: Workspace[];
  products: Product[];
  profiles: Profile[];
  listings: Listing[];
  matches: Match[];
  matchedDemands: Demand[];
  supplierOffers: SupplierOffer[];
  buyerDemands: Demand[];
  agreements: Agreement[];
  stockLoadFailed: boolean;
  loadError: boolean;
  saved?: string;
  error?: string;
}) {
  const profilesByOrg = new Map(profiles.map((profile) => [profile.organization_id, profile]));
  const listingsById = new Map(listings.map((listing) => [listing.id, listing]));
  const productsByOrg = new Map<string, Product[]>();
  for (const product of products) {
    const rows = productsByOrg.get(product.organization_id) ?? [];
    rows.push(product);
    productsByOrg.set(product.organization_id, rows);
  }
  const demandsById = new Map(matchedDemands.map((demand) => [demand.id, demand]));
  const offersByMatch = new Map(supplierOffers.map((offer) => [offer.demand_match_id, offer]));
  const offersByDemand = new Map<string, SupplierOffer[]>();
  for (const offer of supplierOffers) {
    const rows = offersByDemand.get(offer.demand_id) ?? [];
    rows.push(offer);
    offersByDemand.set(offer.demand_id, rows);
  }
  const agreementsByOffer = new Map(agreements.map((agreement) => [agreement.offer_id, agreement]));
  const agreementsById = new Map(agreements.map((agreement) => [agreement.id, agreement]));
  const workspaceIds = new Set(workspaces.map((workspace) => workspace.id));
  const supplierOffersForBuyer = supplierOffers.filter((offer) => offersByDemand.has(offer.demand_id));
  const ownListingsByOrg = new Map<string, Listing[]>();
  for (const listing of listings) {
    const rows = ownListingsByOrg.get(listing.organization_id) ?? [];
    rows.push(listing);
    ownListingsByOrg.set(listing.organization_id, rows);
  }
  const matchesByOrg = new Map<string, Match[]>();
  for (const match of matches) {
    const rows = matchesByOrg.get(match.organization_id) ?? [];
    rows.push(match);
    matchesByOrg.set(match.organization_id, rows);
  }
  const postedDemandIds = new Set(buyerDemands.map((demand) => demand.id));
  const buyerQuotes = supplierOffersForBuyer.filter((offer) => postedDemandIds.has(offer.demand_id));

  return (
    <section className="module-page trade-network-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">BUYERS & SUPPLIERS</p>
          <h1>Trade Network</h1>
          <p className="muted">Connect business demand with real, stock-backed supply. Send quotations and agree terms before any goods move.</p>
        </div>
      </div>

      {saved && savedMessages[saved] && <p className="inline-notice success-notice" role="status">{savedMessages[saved]}</p>}
      {error && <p className="inline-notice error-notice" role="alert">{errorMessages[error] ?? "XiAV could not complete that action. Refresh and try again."}</p>}
      {loadError && (
        <p className="inline-notice error-notice" role="alert">
          Some Trade Network records could not be loaded. No records were changed. Refresh the page or check the database permissions.
        </p>
      )}

      <div className="trade-network-intro">
        <div>
          <strong>How it works</strong>
          <p>Publish your supplier profile, list only stock you have recorded, and let XiAV match open buyer requests. A quotation is not an order. Both sides must accept the trade agreement before it is confirmed.</p>
        </div>
        <span className="trade-network-safety-mark">◇</span>
      </div>

      {workspaces.length === 0 ? (
        <div className="module-empty">
          <h3>Create a business workspace first</h3>
          <p>Trade Network supply and buying requests are attached to your XiAV business workspace.</p>
        </div>
      ) : (
        <>
          <div className="trade-network-workspaces">
            {workspaces.map((workspace) => {
              const manager = canManage(workspace.role);
              const profile = profilesByOrg.get(workspace.id);
              const workspaceProducts = productsByOrg.get(workspace.id) ?? [];
              const workspaceListings = ownListingsByOrg.get(workspace.id) ?? [];
              const existingProductIds = new Set(workspaceListings.map((listing) => listing.product_id));
              const workspaceMatches = matchesByOrg.get(workspace.id) ?? [];

              return (
                <article className="trade-network-workspace-card" key={workspace.id}>
                  <div className="trade-network-workspace-heading">
                    <div>
                      <p className="eyebrow">BUSINESS WORKSPACE</p>
                      <h2>{workspace.name}</h2>
                    </div>
                    <span className={profile?.is_published && profile.accepts_demand ? "trade-network-state is-live" : "trade-network-state"}>
                      {profile?.is_published && profile.accepts_demand ? "Published supplier" : "Supplier not active"}
                    </span>
                  </div>

                  <section className="trade-network-section">
                    <div className="trade-network-section-title">
                      <div>
                        <h3>Supplier profile</h3>
                        <p>Tell other businesses who you are and where you operate.</p>
                      </div>
                    </div>
                    {manager ? (
                      <form action={saveNetworkProfile} className="trade-network-form">
                        <input type="hidden" name="organization_id" value={workspace.id}/>
                        <div className="trade-network-form-grid">
                          <label className="field">
                            Public business name
                            <input name="public_name" defaultValue={profile?.public_name ?? workspace.name} minLength={2} maxLength={120} required/>
                          </label>
                          <label className="field">
                            District
                            <input name="district" defaultValue={profile?.district ?? ""} minLength={2} maxLength={100} placeholder="For example, Manafwa" required/>
                          </label>
                          <label className="field">
                            City or town
                            <input name="city" defaultValue={profile?.city ?? ""} minLength={2} maxLength={100} placeholder="For example, Mbale" required/>
                          </label>
                        </div>
                        <label className="field">
                          About your business
                          <textarea name="about" defaultValue={profile?.about ?? ""} rows={3} maxLength={700} placeholder="What do you supply and what should buyers know?"/>
                        </label>
                        <div className="trade-network-form-grid trade-network-form-grid-compact">
                          <label className="field">
                            Supplier profile
                            <select name="is_published" defaultValue={profile?.is_published ? "true" : "false"}>
                              <option value="false">Private — not discoverable</option>
                              <option value="true">Publish supplier profile</option>
                            </select>
                          </label>
                          <label className="field">
                            Buyer requests
                            <select name="accepts_demand" defaultValue={profile?.accepts_demand === false ? "false" : "true"}>
                              <option value="true">Accept matched buyer requests</option>
                              <option value="false">Pause new buyer matches</option>
                            </select>
                          </label>
                        </div>
                        <div className="trade-network-form-footer">
                          <span className="module-helper">Published profiles are visible to signed-in Trade Network participants. XiAV does not independently verify business identity.</span>
                          <button className="button button-primary" type="submit">Save supplier profile</button>
                        </div>
                      </form>
                    ) : (
                      <p className="muted">Your workspace role is {workspace.role}. Ask an owner, admin or manager to manage the supplier profile.</p>
                    )}
                  </section>

                  <section className="trade-network-section">
                    <div className="trade-network-section-title">
                      <div>
                        <h3>Your supply listings</h3>
                        <p>Available quantities are checked against your recorded stock ledger.</p>
                      </div>
                      <span className="trade-network-count">{workspaceListings.length} listing{workspaceListings.length === 1 ? "" : "s"}</span>
                    </div>
                    {stockLoadFailed && (
                      <p className="inline-notice error-notice">Stock totals could not be verified. XiAV will not activate a supply listing until the ledger can be checked.</p>
                    )}
                    {workspaceListings.length > 0 && (
                      <div className="trade-network-listings">
                        {workspaceListings.map((listing) => {
                          const currentStock = workspaceProducts.find((product) => product.id === listing.product_id)?.quantity ?? 0;
                          return (
                            <form action={saveSupplyListing} className="trade-network-listing" key={listing.id}>
                              <input type="hidden" name="organization_id" value={workspace.id}/>
                              <input type="hidden" name="product_id" value={listing.product_id}/>
                              <div className="trade-network-listing-heading">
                                <div>
                                  <strong>{listing.product_name}</strong>
                                  <span>{listing.product_category || "Product"} · per {listing.product_unit} · {numberLabel(currentStock)} recorded in inventory</span>
                                </div>
                                <span className={listing.is_active ? "trade-network-state is-live" : "trade-network-state"}>{listing.is_active ? "Listed" : "Paused"}</span>
                              </div>
                              <div className="trade-network-form-grid trade-network-form-grid-listing">
                                <label className="field">
                                  Available quantity
                                  <input name="available_quantity" type="number" inputMode="decimal" min="0.001" max="1000000000" step="0.001" defaultValue={numberLabel(listing.available_quantity).replace(/,/g, "")} required/>
                                </label>
                                <label className="field">
                                  Minimum order
                                  <input name="minimum_order_quantity" type="number" min="0.001" step="0.001" defaultValue={numberLabel(listing.minimum_order_quantity).replace(/,/g, "")} required/>
                                </label>
                                <label className="field">
                                  Asking price per {listing.product_unit} ({listing.currency})
                                  <input name="asking_price" type="number" min="0" step="0.01" defaultValue={Number(listing.asking_price)} required/>
                                </label>
                                <label className="field">
                                  Lead time (days)
                                  <input name="lead_time_days" type="number" min="0" max="365" step="1" defaultValue={listing.lead_time_days} required/>
                                </label>
                                <label className="field">
                                  Listing status
                                  <select name="is_active" defaultValue={listing.is_active ? "true" : "false"}>
                                    <option value="true">Active — match buyers</option>
                                    <option value="false">Paused — hide from matching</option>
                                  </select>
                                </label>
                              </div>
                              <div className="trade-network-form-footer">
                                <span className="module-helper">The database rechecks stock and reserved quantities before an offer or trade is accepted.</span>
                                <button className="button button-secondary button-small" type="submit" disabled={!manager || stockLoadFailed && listing.is_active}>Save listing</button>
                              </div>
                            </form>
                          );
                        })}
                      </div>
                    )}
                    {manager && (
                      <form action={saveSupplyListing} className="trade-network-new-listing">
                        <input type="hidden" name="organization_id" value={workspace.id}/>
                        <h4>Publish another product</h4>
                        <div className="trade-network-form-grid trade-network-form-grid-listing">
                          <label className="field">
                            Product
                            <select name="product_id" defaultValue="" required>
                              <option value="" disabled>Choose a product</option>
                              {workspaceProducts.filter((product) => !existingProductIds.has(product.id)).map((product) => (
                                <option key={product.id} value={product.id} disabled={product.quantity <= 0}>
                                  {product.name} — {numberLabel(product.quantity)} {product.unit} recorded
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            Available quantity
                            <input name="available_quantity" type="number" min="0.001" max="1000000000" step="0.001" placeholder="Counted stock" required/>
                          </label>
                          <label className="field">
                            Minimum order
                            <input name="minimum_order_quantity" type="number" min="0.001" step="0.001" placeholder="For example, 10" required/>
                          </label>
                          <label className="field">
                            Asking price per unit ({workspace.default_currency})
                            <input name="asking_price" type="number" min="0" step="0.01" placeholder="Your price" required/>
                          </label>
                          <label className="field">
                            Lead time (days)
                            <input name="lead_time_days" type="number" min="0" max="365" step="1" defaultValue="0" required/>
                          </label>
                        </div>
                        <input type="hidden" name="is_active" value="true"/>
                        <div className="trade-network-form-footer">
                          <span className="module-helper">A product must have a positive, recorded stock balance. Publish your supplier profile first.</span>
                          <button className="button button-primary button-small" type="submit" disabled={!profile?.is_published || !profile.accepts_demand || stockLoadFailed || workspaceProducts.every((product) => product.quantity <= 0 || existingProductIds.has(product.id))}>Publish supply listing</button>
                        </div>
                      </form>
                    )}
                    {workspaceListings.length === 0 && workspaceProducts.length === 0 && (
                      <div className="module-empty"><h4>No active products found</h4><p>Add products and record received stock in Inventory first.</p></div>
                    )}
                  </section>

                  <section className="trade-network-section">
                    <div className="trade-network-section-title">
                      <div>
                        <h3>Matched buyer requests</h3>
                        <p>Matching considers product, unit, quantity, budget and supplier location.</p>
                      </div>
                      <span className="trade-network-count">{workspaceMatches.length} match{workspaceMatches.length === 1 ? "" : "es"}</span>
                    </div>
                    {workspaceMatches.length === 0 ? (
                      <div className="module-empty"><h4>No matched requests yet</h4><p>New buyer requests appear here when they match an active listing and published supplier profile.</p></div>
                    ) : (
                      <div className="trade-network-matches">
                        {workspaceMatches.map((match) => {
                          const demand = demandsById.get(match.demand_id);
                          const listing = listingsById.get(match.listing_id);
                          const existingOffer = offersByMatch.get(match.id);
                          if (!demand || !listing) return null;
                          const maxQuantity = Math.min(Number(demand.quantity), Number(listing.available_quantity));
                          return (
                            <article className="trade-network-match" key={match.id}>
                              <div className="trade-network-listing-heading">
                                <div>
                                  <strong>{demand.title}</strong>
                                  <span>{numberLabel(demand.quantity)} {demand.unit} requested · {demand.city}, {demand.district}</span>
                                </div>
                                <span className="trade-network-match-score">{match.match_score}% match</span>
                              </div>
                              <p className="trade-network-match-budget">
                                Buyer budget: {demand.max_unit_price == null ? "Not specified" : money(demand.max_unit_price, demand.currency) + " per " + demand.unit}
                              </p>
                              {match.match_reasons?.length > 0 && (
                                <ul className="trade-network-reasons">
                                  {match.match_reasons.slice(0, 4).map((reason) => <li key={reason}>{reason}</li>)}
                                </ul>
                              )}
                              {existingOffer ? (
                                <p className="inline-notice success-notice">Quotation already sent: {numberLabel(existingOffer.offered_quantity)} {demand.unit} at {money(existingOffer.unit_price, existingOffer.currency)} per unit. Status: {existingOffer.status}.</p>
                              ) : demand.status !== "open" ? (
                                <p className="module-helper">This buyer request is closed.</p>
                              ) : manager && profile?.is_published && profile.accepts_demand ? (
                                <form action={sendSupplierOffer} className="trade-network-offer-form">
                                  <input type="hidden" name="organization_id" value={workspace.id}/>
                                  <input type="hidden" name="demand_match_id" value={match.id}/>
                                  <label className="field">
                                    Quote quantity ({demand.unit})
                                    <input name="offered_quantity" type="number" min={Number(listing.minimum_order_quantity)} max={Number(listing.available_quantity)} step="0.001" defaultValue={maxQuantity} required/>
                                  </label>
                                  <label className="field">
                                    Price per {demand.unit} ({listing.currency})
                                    <input name="unit_price" type="number" min="0" step="0.01" defaultValue={Number(listing.asking_price)} required/>
                                  </label>
                                  <label className="field">
                                    Lead time (days)
                                    <input name="lead_time_days" type="number" min="0" max="365" step="1" defaultValue={listing.lead_time_days} required/>
                                  </label>
                                  <label className="field">
                                    Note for buyer
                                    <input name="notes" maxLength={1000} placeholder="Optional terms or clarification"/>
                                  </label>
                                  <div className="trade-network-form-footer">
                                    <span className="module-helper">A quotation is a proposal, not an accepted order or payment request.</span>
                                    <button className="button button-primary button-small" type="submit">Send quotation</button>
                                  </div>
                                </form>
                              ) : (
                                <p className="module-helper">Publish your supplier profile and enable buyer requests to send a quotation.</p>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </article>
              );
            })}
          </div>

          <section className="trade-network-buyer-section">
            <div className="module-page-heading">
              <div>
                <p className="eyebrow">SOURCE FOR YOUR BUSINESS</p>
                <h2>Post a buyer request</h2>
                <p className="muted">Tell the network what your business needs. XiAV privately matches your request to suppliers; it does not publish your phone number or personal contact details.</p>
              </div>
            </div>
            <div className="trade-network-buyer-grid">
              {workspaces.map((workspace) => (
                <form action={postBuyerDemand} className="trade-network-workspace-card trade-network-form" key={workspace.id}>
                  <input type="hidden" name="organization_id" value={workspace.id}/>
                  <div>
                    <p className="eyebrow">BUYING FOR</p>
                    <h3>{workspace.name}</h3>
                  </div>
                  <label className="field">
                    What do you need?
                    <input name="title" minLength={3} maxLength={160} placeholder="For example, maize grain" required/>
                  </label>
                  <div className="trade-network-form-grid">
                    <label className="field">
                      Category
                      <input name="category" maxLength={100} placeholder="Cereals, produce, materials…"/>
                    </label>
                    <label className="field">
                      Quantity
                      <input name="quantity" type="number" min="0.001" max="1000000000" step="0.001" placeholder="How much?" required/>
                    </label>
                    <label className="field">
                      Unit
                      <input name="unit" minLength={1} maxLength={24} placeholder="kg, bags, tonnes…" required/>
                    </label>
                    <label className="field">
                      Maximum price per unit ({workspace.default_currency})
                      <input name="max_unit_price" type="number" min="0" step="0.01" placeholder="Optional"/>
                    </label>
                    <label className="field">
                      District
                      <input name="district" minLength={2} maxLength={100} placeholder="Where you need it" required/>
                    </label>
                    <label className="field">
                      City or town
                      <input name="city" minLength={2} maxLength={100} placeholder="Nearest town" required/>
                    </label>
                    <label className="field">
                      Needed by
                      <input name="needed_by" type="date"/>
                    </label>
                  </div>
                  <label className="field">
                    Additional requirements
                    <textarea name="description" rows={3} maxLength={1200} placeholder="Packaging, grade, delivery or other requirements"/>
                  </label>
                  <div className="trade-network-form-footer">
                    <span className="module-helper">A posted request is not an order or a commitment to purchase.</span>
                    <button className="button button-primary button-small" type="submit" disabled={!canManage(workspace.role)}>Post buyer request</button>
                  </div>
                </form>
              ))}
            </div>
            {buyerDemands.length > 0 && (
              <div className="trade-network-buyer-history">
                <h3>Your buyer requests</h3>
                <div className="trade-network-history-grid">
                  {buyerDemands.map((demand) => (
                    <article className="trade-network-match" key={demand.id}>
                      <div className="trade-network-listing-heading">
                        <div><strong>{demand.title}</strong><span>{numberLabel(demand.quantity)} {demand.unit} · {demand.city}, {demand.district}</span></div>
                        <span className={demand.status === "open" ? "trade-network-state is-live" : "trade-network-state"}>{demand.status}</span>
                      </div>
                      {buyerQuotes.filter((offer) => offer.demand_id === demand.id).length === 0 ? (
                        <p className="module-helper">No supplier quotations received yet.</p>
                      ) : (
                        <div className="trade-network-quotes">
                          {buyerQuotes.filter((offer) => offer.demand_id === demand.id).map((offer) => {
                            const agreement = agreementsByOffer.get(offer.id);
                            const supplier = profilesByOrg.get(offer.organization_id);
                            return (
                              <div className="trade-network-quote" key={offer.id}>
                                <div>
                                  <strong>{supplier?.public_name ?? "Published supplier"}</strong>
                                  <span>{numberLabel(offer.offered_quantity)} {demand.unit} at {money(offer.unit_price, offer.currency)} per unit · {offer.lead_time_days} day lead time</span>
                                  {offer.notes && <small>{offer.notes}</small>}
                                </div>
                                {agreement ? (
                                  <span className="trade-network-state">{agreement.status.replace(/_/g, " ")}</span>
                                ) : offer.status === "sent" && demand.status === "open" ? (
                                  <form action={selectTradeOffer}>
                                    <input type="hidden" name="offer_id" value={offer.id}/>
                                    <button className="button button-secondary button-small" type="submit">Select quotation</button>
                                  </form>
                                ) : <span className="trade-network-state">Not available</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>

          {agreements.length > 0 && (
            <section className="trade-network-agreements">
              <div className="module-page-heading">
                <div>
                  <p className="eyebrow">HUMAN-APPROVED TRADE</p>
                  <h2>Trade agreements</h2>
                  <p className="muted">Every stage requires a deliberate action from the buyer or supplier. XiAV does not collect payment in this workflow.</p>
                </div>
              </div>
              <div className="trade-network-history-grid">
                {agreements.map((agreement) => {
                  const supplierSide = workspaceIds.has(agreement.supplier_organization_id);
                  const supplierWorkspace = workspaces.find((workspace) => workspace.id === agreement.supplier_organization_id);
                  return (
                    <article className="trade-network-agreement" key={agreement.id}>
                      <div className="trade-network-listing-heading">
                        <div><p className="eyebrow">{agreement.agreement_number}</p><strong>{agreement.product_name_snapshot}</strong></div>
                        <span className={agreement.status === "completed" ? "trade-network-state is-live" : "trade-network-state"}>{agreement.status.replace(/_/g, " ")}</span>
                      </div>
                      <p>{numberLabel(agreement.quantity)} {agreement.unit} · {money(agreement.unit_price, agreement.currency)} per unit</p>
                      <p className="module-helper">{agreement.lead_time_days} day lead time · {supplierSide ? "Your business is the supplier" : "Your business is the buyer"}</p>
                      {supplierSide && agreement.status === "awaiting_supplier" && canManage(supplierWorkspace?.role ?? "") && (
                        <div className="trade-network-action-row">
                          <form action={respondTradeAgreement}>
                            <input type="hidden" name="organization_id" value={agreement.supplier_organization_id}/>
                            <input type="hidden" name="agreement_id" value={agreement.id}/>
                            <input type="hidden" name="accept" value="true"/>
                            <button className="button button-primary button-small" type="submit">Accept supplier agreement</button>
                          </form>
                          <form action={respondTradeAgreement}>
                            <input type="hidden" name="organization_id" value={agreement.supplier_organization_id}/>
                            <input type="hidden" name="agreement_id" value={agreement.id}/>
                            <input type="hidden" name="accept" value="false"/>
                            <button className="button button-secondary button-small" type="submit">Decline</button>
                          </form>
                        </div>
                      )}
                      {!supplierSide && agreement.status === "awaiting_buyer" && (
                        <form action={confirmTradeAgreement}>
                          <input type="hidden" name="agreement_id" value={agreement.id}/>
                          <button className="button button-primary button-small" type="submit">Confirm this agreement</button>
                        </form>
                      )}
                      {supplierSide && agreement.status === "confirmed" && canManage(supplierWorkspace?.role ?? "") && (
                        <form action={dispatchTradeAgreement}>
                          <input type="hidden" name="organization_id" value={agreement.supplier_organization_id}/>
                          <input type="hidden" name="agreement_id" value={agreement.id}/>
                          <button className="button button-secondary button-small" type="submit">Mark goods dispatched</button>
                        </form>
                      )}
                      {!supplierSide && agreement.status === "dispatched" && (
                        <form action={confirmTradeReceipt} className="trade-network-receipt-action">
                          <input type="hidden" name="agreement_id" value={agreement.id}/>
                          <p className="module-helper">Only confirm after the goods physically arrive. This action completes the agreement and deducts the agreed quantity from the supplier's stock ledger.</p>
                          <button className="button button-primary button-small" type="submit">Confirm goods received</button>
                        </form>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
      <p className="module-helper trade-network-footer">Supply listings are based on recorded stock. Supplier profiles and quotations contain seller-provided information, not XiAV identity or quality certification. Verify the goods and terms before confirming a trade.</p>
    </section>
  );
}
