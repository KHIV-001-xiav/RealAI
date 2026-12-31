"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type AccountStatus = "active" | "suspended" | "unverified";
type AccountNote = { id: string; note: string; createdAt: string; authorUserId: string };
type AccountAction = { id: string; action: string; outcome: string; reason: string | null; createdAt: string };
export type FounderAccount = {
  id: string;
  email: string;
  phone: string;
  displayName: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  status: AccountStatus;
  isFounder: boolean;
  businesses: Array<{ id: string; name: string; slug: string; countryCode: string; archived: boolean; createdAt: string }>;
  lastActivity: { eventName: string; route: string; createdAt: string } | null;
  notes: AccountNote[];
  actions: AccountAction[];
};

type Filter = "all" | AccountStatus;
type Intent = { action: "suspend" | "restore" | "delete"; account: FounderAccount };

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function statusLabel(status: AccountStatus): string {
  return status === "suspended" ? "Sign-in blocked" : status === "unverified" ? "Email unverified" : "Active";
}

export function FounderAccountsManager({ initialAccounts }: { initialAccounts: FounderAccount[] }) {
  const router = useRouter();
  const [accounts, setAccounts] = useState(initialAccounts);
  useEffect(() => setAccounts(initialAccounts), [initialAccounts]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState(initialAccounts[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [intent, setIntent] = useState<Intent | null>(null);
  const [reason, setReason] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  const filteredAccounts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return accounts.filter((account) => {
      if (filter !== "all" && account.status !== filter) return false;
      if (!needle) return true;
      return [account.displayName, account.email, account.id, ...account.businesses.map((item) => item.name)]
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [accounts, filter, query]);

  const selected = filteredAccounts.find((account) => account.id === selectedId) ?? filteredAccounts[0] ?? null;

  async function post(payload: Record<string, string>) {
    setError("");
    setSuccess("");
    const response = await fetch("/api/founder/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({})) as { message?: string };
    if (!response.ok) throw new Error(result.message || "The account action could not be completed.");
    setSuccess(result.message || "Account updated.");
    router.refresh();
  }

  function submitNote() {
    if (!selected || note.trim().length < 3) return;
    setBusy(true);
    void (async () => {
      try {
        await post({ action: "note", userId: selected.id, note: note.trim() });
        setNote("");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not save the support note.");
      } finally {
        setBusy(false);
      }
    })();
  }

  function submitIntent() {
    if (!intent) return;
    const activeIntent = intent;
    setBusy(true);
    void (async () => {
      try {
        await post({
          action: activeIntent.action,
          userId: activeIntent.account.id,
          reason: reason.trim(),
          confirmEmail: confirmEmail.trim(),
        });
        setIntent(null);
        setReason("");
        setConfirmEmail("");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "The account action could not be completed.");
      } finally {
        setBusy(false);
      }
    })();
  }

  const countActive = accounts.filter((item) => item.status === "active").length;
  const countSuspended = accounts.filter((item) => item.status === "suspended").length;
  const countOwners = accounts.filter((item) => item.businesses.length > 0).length;

  return (
    <div className="founder-accounts">
      <section className="founder-account-stats" aria-label="Account totals">
        <article><span>All accounts</span><strong>{accounts.length.toLocaleString()}</strong></article>
        <article><span>Active</span><strong>{countActive.toLocaleString()}</strong></article>
        <article><span>Blocked</span><strong>{countSuspended.toLocaleString()}</strong></article>
        <article><span>Business owners</span><strong>{countOwners.toLocaleString()}</strong></article>
      </section>

      {error ? <div className="founder-account-alert error" role="alert">{error}</div> : null}
      {success ? <div className="founder-account-alert success" role="status">{success}</div> : null}

      <section className="founder-account-workspace">
        <div className="founder-account-list-panel">
          <div className="founder-account-list-heading">
            <div><span className="founder-eyebrow">CUSTOMER DIRECTORY</span><h2>Registered users</h2></div>
            <span className="founder-account-count">{filteredAccounts.length}</span>
          </div>
          <label className="founder-account-search">
            <span>Search by name, email, business or account ID</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search accounts..." />
          </label>
          <div className="founder-account-filters" aria-label="Filter accounts">
            {(["all", "active", "unverified", "suspended"] as Filter[]).map((value) => (
              <button key={value} type="button" className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>
                {value === "all" ? "All" : value === "unverified" ? "Unverified" : value === "suspended" ? "Blocked" : "Active"}
              </button>
            ))}
          </div>
          <div className="founder-account-list">
            {filteredAccounts.length ? filteredAccounts.map((account) => (
              <button type="button" key={account.id} onClick={() => setSelectedId(account.id)} className={"founder-account-row" + (selected?.id === account.id ? " selected" : "")}>
                <span className="founder-account-avatar">{(account.displayName || account.email || "X").slice(0, 1).toUpperCase()}</span>
                <span className="founder-account-row-main">
                  <strong>{account.displayName}</strong>
                  <small>{account.email || "No email address"}</small>
                  <small>{account.businesses.length} business{account.businesses.length === 1 ? "" : "es"} · Joined {formatDate(account.createdAt).split(",")[0]}</small>
                </span>
                <span className={"founder-account-status " + account.status}>{statusLabel(account.status)}</span>
              </button>
            )) : <div className="founder-account-empty">No accounts match this search.</div>}
          </div>
        </div>

        <div className="founder-account-detail">
          {selected ? (
            <>
              <div className="founder-account-detail-top">
                <div>
                  <span className="founder-eyebrow">ACCOUNT PROFILE</span>
                  <h2>{selected.displayName}</h2>
                  <p>{selected.email || "No email address on file"}</p>
                </div>
                <span className={"founder-account-status " + selected.status}>{statusLabel(selected.status)}</span>
              </div>
              <div className="founder-account-actions">
                {selected.email ? <a className="founder-account-action primary" href={"mailto:" + encodeURIComponent(selected.email) + "?subject=" + encodeURIComponent("Support from XiAV")}>Email owner</a> : null}
                {selected.phone ? <a className="founder-account-action" href={"tel:" + encodeURIComponent(selected.phone)}>Call owner</a> : null}
                <button type="button" className="founder-account-action" onClick={() => {
                  void navigator.clipboard.writeText(selected.id).then(() => setSuccess("Account ID copied.")).catch(() => setError("Clipboard access is unavailable on this device."));
                }}>Copy account ID</button>
                {!selected.isFounder ? (
                  selected.status === "suspended"
                    ? <button type="button" className="founder-account-action" onClick={() => { setIntent({ action: "restore", account: selected }); setReason(""); }}>Restore sign-in</button>
                    : <button type="button" className="founder-account-action" onClick={() => { setIntent({ action: "suspend", account: selected }); setReason(""); }}>Block sign-in</button>
                ) : <span className="founder-account-protected">Founder account protected</span>}
                {!selected.isFounder ? <button type="button" className="founder-account-action danger" onClick={() => { setIntent({ action: "delete", account: selected }); setReason(""); setConfirmEmail(""); }}>Delete account</button> : null}
              </div>

              <div className="founder-account-facts">
                <div><span>Account created</span><strong>{formatDate(selected.createdAt)}</strong></div>
                <div><span>Last sign-in</span><strong>{formatDate(selected.lastSignInAt)}</strong></div>
                <div><span>Email verification</span><strong>{selected.emailConfirmed ? "Verified" : "Not verified"}</strong></div>
                <div><span>Phone</span><strong>{selected.phone || "Not provided"}</strong></div>
                <div><span>Businesses created</span><strong>{selected.businesses.length.toLocaleString()}</strong></div>
                <div className="wide"><span>Account ID</span><code>{selected.id}</code></div>
                <div className="wide"><span>Last recorded XiAV activity</span><strong>{selected.lastActivity ? selected.lastActivity.eventName.replaceAll("_", " ") + " · " + selected.lastActivity.route + " · " + formatDate(selected.lastActivity.createdAt) : "No activity recorded yet"}</strong></div>
              </div>

              <section className="founder-account-section">
                <div className="founder-account-section-heading"><h3>Businesses created</h3><span>{selected.businesses.length}</span></div>
                {selected.businesses.length ? (
                  <div className="founder-account-businesses">
                    {selected.businesses.map((business) => (
                      <div key={business.id}>
                        <span className="business-symbol">◈</span>
                        <div><strong>{business.name}</strong><small>{business.countryCode} · {business.slug}</small></div>
                        <span className={business.archived ? "archived" : "live"}>{business.archived ? "Archived" : "Active"}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="founder-account-muted">This account has not created a business workspace yet.</p>}
              </section>

              <section className="founder-account-section">
                <div className="founder-account-section-heading"><h3>Private support notes</h3><span>{selected.notes.length}</span></div>
                <label className="founder-account-note-field">
                  <span>Record what you did to help this owner. Only founder admins can see these notes.</span>
                  <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="Example: Helped the owner correct their inventory setup..." />
                </label>
                <button type="button" className="founder-account-action primary" disabled={busy || note.trim().length < 3} onClick={submitNote}>{busy ? "Saving..." : "Save private note"}</button>
                {selected.notes.length ? (
                  <div className="founder-account-note-list">
                    {selected.notes.map((item) => <article key={item.id}><p>{item.note}</p><small>{formatDate(item.createdAt)}</small></article>)}
                  </div>
                ) : <p className="founder-account-muted">No support notes have been recorded for this owner.</p>}
              </section>

              <section className="founder-account-section">
                <div className="founder-account-section-heading"><h3>Account action history</h3><span>{selected.actions.length}</span></div>
                {selected.actions.length ? (
                  <div className="founder-account-history">
                    {selected.actions.map((item) => <div key={item.id}><strong>{item.action.replaceAll("_", " ")}</strong><span>{item.outcome}</span><small>{formatDate(item.createdAt)}{item.reason ? " · " + item.reason : ""}</small></div>)}
                  </div>
                ) : <p className="founder-account-muted">No moderation actions recorded.</p>}
              </section>
              <p className="founder-account-security-note">Privacy and safety: this console shows account contact details and platform activity metadata only. It does not reveal passwords, payment credentials, private AI conversations or customer messages.</p>
            </>
          ) : (
            <div className="founder-account-empty detail-empty">Choose an account to see its details and provide support.</div>
          )}
        </div>
      </section>

      {intent ? (
        <div className="founder-account-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setIntent(null); }}>
          <section className="founder-account-modal" role="dialog" aria-modal="true" aria-labelledby="founder-account-modal-title">
            <span className="founder-eyebrow">CONFIRM ACCOUNT ACTION</span>
            <h2 id="founder-account-modal-title">{intent.action === "delete" ? "Permanently delete this account?" : intent.action === "suspend" ? "Block new sign-ins?" : "Restore account access?"}</h2>
            <p>{intent.action === "delete"
              ? "This removes the authentication account and its profile. Linked business, payment, inventory or stored-file records may prevent deletion; XiAV will not automatically erase or transfer those records."
              : intent.action === "suspend"
                ? "The owner will be blocked from signing in until you restore access. Existing access tokens may remain valid until they expire."
                : "The owner will be allowed to sign in again."}</p>
            {intent.action === "delete" ? (
              <label><span>Type the owner's email exactly to confirm</span><input value={confirmEmail} onChange={(event) => setConfirmEmail(event.target.value)} autoComplete="off" placeholder={intent.account.email} /></label>
            ) : null}
            <label><span>{intent.action === "delete" ? "Reason (required)" : "Support or moderation reason (required)"}</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} placeholder="Record why this action is necessary..." /></label>
            <div className="founder-account-modal-actions">
              <button type="button" className="founder-account-action" disabled={busy} onClick={() => setIntent(null)}>Cancel</button>
              <button type="button" className={"founder-account-action " + (intent.action === "delete" ? "danger" : "primary")} disabled={busy || reason.trim().length < 10 || (intent.action === "delete" && confirmEmail.trim().toLowerCase() !== intent.account.email.toLowerCase())} onClick={submitIntent}>
                {busy ? "Processing..." : intent.action === "delete" ? "Delete permanently" : intent.action === "suspend" ? "Block sign-in" : "Restore access"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
