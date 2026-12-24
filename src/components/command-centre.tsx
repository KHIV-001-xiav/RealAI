"use client";

import { useState, type FormEvent } from "react";
import { createCustomerWithApproval, createProductWithApproval, recordReceivedStockWithApproval } from "@/app/dashboard/agent-actions";
import { isProductCreationCommand, parseProductDraft, type SpokenProductDraft } from "../../apps/mobile/src/lib/spoken-product-parser";

type SpeechAlternative = { transcript: string };
type SpeechResult = { [index: number]: SpeechAlternative; isFinal: boolean };
type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
};
type SpeechErrorEvent = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const agents = [
  {
    name: "Sales agent",
    symbol: "↗",
    description: "Customer enquiries, quotations and follow-ups.",
    tasks: ["Lead follow-up", "Quotations", "Sales summaries"],
  },
  {
    name: "Marketing agent",
    symbol: "◇",
    description: "Product campaigns grounded in your real catalogue and sales records.",
    tasks: ["Platform-specific drafts", "Local-language copy", "Campaign ideas"],
  },
  {
    name: "Inventory agent",
    symbol: "▦",
    description: "Stock levels, low-stock alerts and movements.",
    tasks: ["Stock tracking", "Reorder alerts", "Stock reports"],
  },
  {
    name: "Finance agent",
    symbol: "◈",
    description: "Income, expenses, cash flow and reconciliation.",
    tasks: ["Cash summaries", "Expense tracking", "Reconciliation"],
  },
  {
    name: "Customer care agent",
    symbol: "◎",
    description: "Customer questions, order updates and service.",
    tasks: ["Customer replies", "Order updates", "Issue summaries"],
  },
  {
    name: "Operations agent",
    symbol: "⌘",
    description: "Daily tasks, order coordination and business insights.",
    tasks: ["Daily briefings", "Order coordination", "Business insights"],
  },
];

type WorkspaceChoice = { id: string; name: string };
type CustomerDraft = {
  name: string;
  businessName: string;
  phone: string;
  email: string;
};
type AgentProductChoice = {
  id: string;
  organization_id: string;
  name: string;
  sku: string;
  unit: string;
  workspace_name: string;
};
type StockDraft = {
  quantity: string;
  productQuery: string;
  note: string;
  matches: AgentProductChoice[];
};

function parseCustomerDraft(commandText: string): CustomerDraft | null {
  const start = commandText.trim().match(/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\s+(.+)$/i);
  if (!start) return null;

  const sections = start[1].split(/[,;]+/).map((item) => item.trim()).filter(Boolean);
  const name = sections.shift() ?? "";
  const draft: CustomerDraft = { name, businessName: "", phone: "", email: "" };

  for (const field of sections) {
    const match = field.match(/^(phone|tel|email|business|company)(?:\s+name)?\s*[:=]?\s*(.+)$/i);
    if (!match) continue;
    const value = match[2].trim();
    switch (match[1].toLowerCase()) {
      case "phone":
      case "tel":
        draft.phone = value;
        break;
      case "email":
        draft.email = value;
        break;
      case "business":
      case "company":
        draft.businessName = value;
        break;
    }
  }

  if (!draft.name || draft.name.length > 160) return null;
  return draft;
}

function parseStockDraft(commandText: string): { quantity: number; productQuery: string } | null {
  const match = commandText.trim().match(/^(?:please\s+)?(?:receive|record)\s+stock\s+(\d+(?:\.\d+)?)\s+(?:for|of)\s+(.+)$/i);
  if (!match) return null;
  const quantity = Number(match[1]);
  const productQuery = match[2].trim();
  if (!Number.isFinite(quantity) || quantity <= 0 || !productQuery) return null;
  return { quantity, productQuery };
}

export function CommandCentre({ workspaces, products }: { workspaces: WorkspaceChoice[]; products: AgentProductChoice[] }) {
  const [command, setCommand] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [running, setRunning] = useState(false);
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft | null>(null);
  const [productDraft, setProductDraft] = useState<SpokenProductDraft | null>(null);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0].id : "");
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [stockDraft, setStockDraft] = useState<StockDraft | null>(null);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [recordingStock, setRecordingStock] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  async function confirmCustomerCreation() {
    if (!customerDraft || !selectedWorkspaceId || creatingCustomer) return;
    setCreatingCustomer(true);
    setNotice("Saving the approved customer record…");
    try {
      const result = await createCustomerWithApproval({
        organizationId: selectedWorkspaceId,
        name: customerDraft.name,
        businessName: customerDraft.businessName,
        phone: customerDraft.phone,
        email: customerDraft.email,
      });
      setReply(result.message);
      setNotice(result.ok ? "Customer record saved." : "Customer was not saved.");
      if (result.ok) {
        setCustomerDraft(null);
        setCommand("");
      }
    } catch {
      setNotice("Something went wrong. XiAV could not confirm that the customer was saved.");
    } finally {
      setCreatingCustomer(false);
    }
  }

  async function confirmProductCreation() {
    if (!productDraft || !selectedWorkspaceId || creatingProduct) return;
    setCreatingProduct(true);
    setNotice("Saving the product and opening stock after your approval…");
    try {
      const result = await createProductWithApproval({
        organizationId: selectedWorkspaceId,
        name: productDraft.name,
        sku: productDraft.sku,
        category: productDraft.category,
        unit: productDraft.unit,
        costPrice: productDraft.costPrice ? Number(productDraft.costPrice) : null,
        sellingPrice: Number(productDraft.sellingPrice),
        reorderLevel: Number(productDraft.reorderLevel),
        initialQuantity: Number(productDraft.initialQuantity),
      });
      setReply(result.message);
      setNotice(result.ok ? "Product and opening stock saved." : "Product was not saved.");
      if (result.ok) {
        setProductDraft(null);
        setCommand("");
      }
    } catch {
      setNotice("Something went wrong. XiAV could not confirm that the product was saved.");
    } finally {
      setCreatingProduct(false);
    }
  }

  async function confirmStockReceipt() {
    if (!stockDraft || !selectedProductId || recordingStock) return;
    const selectedProduct = stockDraft.matches.find((product) => product.id === selectedProductId);
    if (!selectedProduct) {
      setNotice("Choose the product that matches the stock you received.");
      return;
    }

    setRecordingStock(true);
    setNotice("Recording the approved stock receipt…");
    try {
      const result = await recordReceivedStockWithApproval({
        productId: selectedProduct.id,
        quantity: Number(stockDraft.quantity),
        note: stockDraft.note,
      });
      setReply(result.message);
      setNotice(result.ok ? "Stock receipt recorded." : "Stock receipt was not recorded.");
      if (result.ok) {
        setStockDraft(null);
        setCommand("");
      }
    } catch {
      setNotice("Something went wrong. XiAV could not confirm that stock was recorded.");
    } finally {
      setRecordingStock(false);
    }
  }

  function toggleReplySpeech() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setNotice("Spoken replies are not supported in this browser. You can read the text reply instead.");
      return;
    }

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    if (!reply.trim()) return;
    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.lang = "en-UG";
    utterance.rate = 1;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setNotice("XiAV could not play the spoken reply. You can still read the text.");
    };

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  function startListening() {
    if (typeof window === "undefined") return;

    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      setNotice(
        "Voice capture is not supported in this browser. Type your request instead.",
      );
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const spokenText = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();

      if (spokenText) setCommand(spokenText);
    };
    recognition.onerror = (event) => {
      setListening(false);
      const message =
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access is blocked. Allow microphone access for this site in your browser settings."
          : event.error === "no-speech"
            ? "I did not hear anything. Tap the microphone and try again."
            : "Voice capture stopped. You can type your request instead.";
      setNotice(message);
    };
    recognition.onend = () => setListening(false);

    setNotice("Listening… Speak clearly.");
    setListening(true);

    try {
      recognition.start();
    } catch {
      setListening(false);
      setNotice("The microphone could not start. Please try again.");
    }
  }

  async function reviewCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!command.trim() || running) return;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);

    if (isProductCreationCommand(command.trim())) {
      const proposedProduct = parseProductDraft(command);
      if (!proposedProduct) {
        setNotice("Try: add product Matooke, unit bunch, price 36000, opening stock 100. You can also say the product code, cost and reorder level.");
        return;
      }
      if (workspaces.length === 0) {
        setNotice("Create a business workspace before adding products.");
        return;
      }
      const workspaceId = selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : "");
      if (!workspaceId) {
        setNotice("Choose the business workspace where this product should be created.");
        return;
      }
      setProductDraft(proposedProduct);
      setCustomerDraft(null);
      setStockDraft(null);
      setSelectedWorkspaceId(workspaceId);
      setReply("");
      setNotice("Review the product details and approve. XiAV will save the product and opening stock together.");
      return;
    }
    if (/^(?:please\s+)?(?:receive|record)\s+stock\b/i.test(command.trim())) {
      setCustomerDraft(null);
      setProductDraft(null);
      setStockDraft(null);
      const proposedStock = parseStockDraft(command);
      if (!proposedStock) {
        setNotice("Try: receive stock 12 for Maize Flour.");
        return;
      }
      const query = proposedStock.productQuery.toLowerCase();
      const matches = products.filter((product) =>
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase() === query
      );
      if (matches.length === 0) {
        setNotice("I couldn't find an active product matching that name. Add the product first or check its name.");
        return;
      }
      setStockDraft({
        quantity: String(proposedStock.quantity),
        productQuery: proposedStock.productQuery,
        note: "",
        matches,
      });
      setSelectedProductId(matches.length === 1 ? matches[0].id : "");
      setCustomerDraft(null);
      setReply("");
      setNotice("Review the product and quantity. XiAV will record stock only after you confirm.");
      return;
    }

    const proposedCustomer = parseCustomerDraft(command);
    if (/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\b/i.test(command.trim())) {
      setStockDraft(null);
      setProductDraft(null);
      if (!proposedCustomer) {
        setNotice("Try: add customer Jane Doe, phone 07..., email jane@example.com.");
        return;
      }
      if (workspaces.length === 0) {
        setNotice("Create a business workspace before adding customers.");
        return;
      }
      setCustomerDraft(proposedCustomer);
      setSelectedWorkspaceId(selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : ""));
      setReply("");
      setNotice("Review the customer details and approve before XiAV saves anything.");
      return;
    }

    const workspaceId = selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : "");
    if (!workspaceId) {
      setNotice(workspaces.length
        ? "Choose the business workspace that XiAV should use for this question."
        : "Create a business workspace before asking XiAV to analyse business records.");
      return;
    }

    setRunning(true);
    setCustomerDraft(null);
    setProductDraft(null);
    setStockDraft(null);
    setReply("");
    setNotice("XiAV is reasoning over authorised business information…");
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: command.trim(), workspaceId }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; message?: string; error?: string; toolsUsed?: string[]; pendingApprovals?: Array<{ id: string; title: string }> }
        | null;

      if (!response.ok || !result?.ok) {
        setNotice(result?.error || "XiAV could not complete that AI request. Please try again.");
        return;
      }

      setReply(result.message || "XiAV completed the request but did not return a written answer.");
      const toolsUsed = Array.isArray(result.toolsUsed) ? result.toolsUsed.length : 0;
      const pendingCount = Array.isArray(result.pendingApprovals) ? result.pendingApprovals.length : 0;
      setNotice(pendingCount
        ? "XiAV prepared " + pendingCount + " action(s) for your approval. Open Approvals to review them. Nothing has been saved yet."
        : toolsUsed
          ? "AI analysis complete using " + toolsUsed + " authorised tool(s). No business records were changed."
          : "AI response ready. No business records were changed.");
    } catch {
      setNotice("XiAV could not reach its AI reasoning service. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="ai-team-section" aria-labelledby="ai-team-title">
      <div className="ai-team-heading">
        <div>
          <p className="eyebrow">YOUR AI WORKFORCE</p>
          <h2 id="ai-team-title">Your AI team</h2>
          <p className="muted">
            Specialist agents for the work that keeps your business moving.
          </p>
        </div>
        <span className="agent-count">6 specialist roles</span>
      </div>

      <div className="agent-grid">
        {agents.map((agent) => (
          <article className="agent-card" key={agent.name}>
            <div className="agent-card-top">
              <span className="agent-symbol" aria-hidden="true">
                {agent.symbol}
              </span>
              <span className="agent-status">{agent.name === "Operations agent" ? "Read-only active" : agent.name === "Marketing agent" ? "Drafts with review" : agent.name === "Inventory agent" || agent.name === "Customer care agent" ? "Approval actions" : "In development"}</span>
            </div>
            <h3>{agent.name}</h3>
            <p>{agent.description}</p>
            <div className="agent-task-list">
              {agent.tasks.map((task) => (
                <span key={task}>{task}</span>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="agent-readiness-note">
        <span className="readiness-indicator" />
        <div>
          <strong>XiAV can read live records and prepare approved actions</strong>
          <p>
            Check inventory, customers and orders. You can approve product creation,
            opening stock, customer creation and stock receipts after reviewing the details and workspace.
          </p>
        </div>
      </div>

      <section className="voice-panel" aria-labelledby="voice-panel-title">
        <div className="voice-panel-copy">
          <p className="eyebrow">VOICE-FIRST CONTROL</p>
          <h2 id="voice-panel-title">Talk to XiAV</h2>
          <p className="muted">
            Speak naturally or type a question. You can edit the words before running them. XiAV can read your records and prepare changes, but important actions wait for your approval.
          </p>
        </div>

        {workspaces.length > 1 && (
          <label className="customer-approval-field" htmlFor="xiav-agent-workspace">
            <span>Business workspace for this request</span>
            <select
              id="xiav-agent-workspace"
              value={selectedWorkspaceId}
              onChange={(event) => setSelectedWorkspaceId(event.target.value)}
              disabled={running}
            >
              <option value="">Choose a business workspace</option>
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
              ))}
            </select>
          </label>
        )}
        {workspaces.length === 1 && (
          <p className="voice-permission-hint">Using workspace: <strong>{workspaces[0].name}</strong></p>
        )}
        <form className="voice-command-form" onSubmit={reviewCommand}>
          <label className="sr-only" htmlFor="xiav-command">
            Your request for XiAV
          </label>
          <input
            id="xiav-command"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder="e.g. Add 100 bunches of matooke at 36,000 UGX, add customer Jane Doe, or check low stock…"
            maxLength={1000}
            disabled={running}
          />
          <button
            className={listening ? "mic-button mic-button-active" : "mic-button"}
            type="button"
            onClick={startListening}
            aria-label={listening ? "Listening to your voice" : "Start voice input"}
            aria-pressed={listening}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="2.5" width="6" height="12" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7" />
            </svg>
          </button>
          <button className="button button-primary command-review-button" type="submit" disabled={!command.trim() || running}>
            {running ? "Working…" : "Run request"}
          </button>
        </form>
        <p className="voice-status" aria-live="polite">
          {notice || (listening ? "Listening…" : "Tap the microphone to speak.")}
        </p>
        {productDraft && (
          <section className="customer-approval-panel" aria-label="Review new product">
            <p className="eyebrow">INVENTORY AGENT · APPROVAL REQUIRED</p>
            <h3>Review product details</h3>
            <p className="customer-approval-copy">
              XiAV prepared this product from your voice request. Nothing is saved until you confirm. Product and opening stock will be recorded together.
            </p>
            {workspaces.length > 1 ? (
              <label className="customer-approval-field">
                <span>Business workspace</span>
                <select value={selectedWorkspaceId} onChange={(event) => setSelectedWorkspaceId(event.target.value)}>
                  <option value="">Choose a workspace</option>
                  {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                </select>
              </label>
            ) : (
              <p className="voice-permission-hint">Workspace: <strong>{workspaces[0]?.name ?? "Choose a workspace"}</strong></p>
            )}
            <label className="customer-approval-field">
              <span>Product name</span>
              <input value={productDraft.name} maxLength={160} onChange={(event) => setProductDraft({ ...productDraft, name: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>SKU / product code</span>
              <input value={productDraft.sku} maxLength={80} onChange={(event) => setProductDraft({ ...productDraft, sku: event.target.value })} />
              {productDraft.generatedSku && <small>XiAV suggested this code. You may change it before saving.</small>}
            </label>
            <label className="customer-approval-field">
              <span>Category (optional)</span>
              <input value={productDraft.category} maxLength={100} onChange={(event) => setProductDraft({ ...productDraft, category: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Unit</span>
              <input value={productDraft.unit} maxLength={24} onChange={(event) => setProductDraft({ ...productDraft, unit: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Cost price (optional)</span>
              <input type="number" min="0" step="any" value={productDraft.costPrice} onChange={(event) => setProductDraft({ ...productDraft, costPrice: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Selling price</span>
              <input type="number" min="0" step="any" value={productDraft.sellingPrice} onChange={(event) => setProductDraft({ ...productDraft, sellingPrice: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Reorder alert level</span>
              <input type="number" min="0" step="any" value={productDraft.reorderLevel} onChange={(event) => setProductDraft({ ...productDraft, reorderLevel: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Opening stock quantity</span>
              <input type="number" min="0" step="any" value={productDraft.initialQuantity} onChange={(event) => setProductDraft({ ...productDraft, initialQuantity: event.target.value })} />
            </label>
            <div className="customer-approval-actions">
              <button type="button" className="button button-secondary" onClick={() => { setProductDraft(null); setCommand(""); }} disabled={creatingProduct}>Cancel</button>
              <button type="button" className="button button-primary" onClick={confirmProductCreation} disabled={
                creatingProduct || !selectedWorkspaceId || !productDraft.name.trim() || !productDraft.sku.trim() ||
                productDraft.sellingPrice.trim() === "" || !Number.isFinite(Number(productDraft.sellingPrice)) ||
                !Number.isFinite(Number(productDraft.initialQuantity)) || Number(productDraft.initialQuantity) < 0
              }>
                {creatingProduct ? "Saving…" : "Confirm & create product"}
              </button>
            </div>
          </section>
        )}
        {stockDraft && (
          <section className="customer-approval-panel stock-approval-panel" aria-label="Review stock receipt">
            <p className="eyebrow">INVENTORY AGENT · APPROVAL REQUIRED</p>
            <h3>Review received stock</h3>
            <p className="customer-approval-copy">
              This records stock that has already physically arrived. It does not place a purchase order or pay a supplier.
            </p>
            {stockDraft.matches.length > 1 ? (
              <label className="customer-approval-field">
                <span>Choose matching product</span>
                <select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)}>
                  <option value="">Choose a product</option>
                  {stockDraft.matches.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} ({product.sku}) · {product.workspace_name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="stock-product-match">
                <span>Product</span>
                <strong>{stockDraft.matches[0].name}</strong>
                <small>{stockDraft.matches[0].sku} · {stockDraft.matches[0].workspace_name}</small>
              </div>
            )}
            <label className="customer-approval-field">
              <span>Quantity received ({stockDraft.matches.find((product) => product.id === selectedProductId)?.unit ?? stockDraft.matches[0].unit})</span>
              <input type="number" min="0.000001" step="any" value={stockDraft.quantity} onChange={(event) => setStockDraft({ ...stockDraft, quantity: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Receipt note (optional)</span>
              <input value={stockDraft.note} maxLength={1000} placeholder="e.g. Delivered by supplier today" onChange={(event) => setStockDraft({ ...stockDraft, note: event.target.value })} />
            </label>
            <div className="customer-approval-actions">
              <button type="button" className="button button-secondary" onClick={() => { setStockDraft(null); setCommand(""); }} disabled={recordingStock}>Cancel</button>
              <button type="button" className="button button-primary" onClick={confirmStockReceipt} disabled={recordingStock || !selectedProductId || !(Number(stockDraft.quantity) > 0)}>
                {recordingStock ? "Saving…" : "Confirm stock receipt"}
              </button>
            </div>
          </section>
        )}
        {customerDraft && (
          <section className="customer-approval-panel" aria-label="Review new customer">
            <p className="eyebrow">CUSTOMER AGENT · APPROVAL REQUIRED</p>
            <h3>Review customer details</h3>
            <p className="customer-approval-copy">XiAV has prepared this customer record. Nothing is saved until you confirm.</p>
            {workspaces.length > 1 && (
              <label className="customer-approval-field">
                <span>Business workspace</span>
                <select value={selectedWorkspaceId} onChange={(event) => setSelectedWorkspaceId(event.target.value)}>
                  <option value="">Choose a workspace</option>
                  {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                </select>
              </label>
            )}
            <label className="customer-approval-field">
              <span>Customer name</span>
              <input value={customerDraft.name} maxLength={160} onChange={(event) => setCustomerDraft({ ...customerDraft, name: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Business name (optional)</span>
              <input value={customerDraft.businessName} maxLength={160} onChange={(event) => setCustomerDraft({ ...customerDraft, businessName: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Phone (optional)</span>
              <input value={customerDraft.phone} maxLength={40} inputMode="tel" onChange={(event) => setCustomerDraft({ ...customerDraft, phone: event.target.value })} />
            </label>
            <label className="customer-approval-field">
              <span>Email (optional)</span>
              <input value={customerDraft.email} maxLength={254} type="email" inputMode="email" onChange={(event) => setCustomerDraft({ ...customerDraft, email: event.target.value })} />
            </label>
            <div className="customer-approval-actions">
              <button type="button" className="button button-secondary" onClick={() => { setCustomerDraft(null); setCommand(""); }} disabled={creatingCustomer}>Cancel</button>
              <button type="button" className="button button-primary" onClick={confirmCustomerCreation} disabled={creatingCustomer || !selectedWorkspaceId || !customerDraft.name.trim()}>
                {creatingCustomer ? "Saving…" : "Confirm & create customer"}
              </button>
            </div>
          </section>
        )}
        {reply && (
          <div className="agent-reply-wrap">
            <pre className="agent-reply" role="status">{reply}</pre>
            <button type="button" className="agent-read-aloud-button" onClick={toggleReplySpeech}>
              {speaking ? "Stop speaking" : "Read reply aloud"}
            </button>
            {notice.includes("Approvals") && (
              <a className="button button-secondary" href="/dashboard/approvals">Review approvals</a>
            )}
          </div>
        )}
        <p className="voice-permission-hint">
          Your browser may ask for microphone permission the first time.
        </p>
      </section>
    </section>
  );
}
