"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createCustomerWithApproval, createProductWithApproval, recordReceivedStockWithApproval } from "@/app/dashboard/agent-actions";
import { recordCashBookEntry } from "@/app/dashboard/cash-book-actions";
import {
  CASH_BOOK_EXPENSE_CATEGORIES,
  CASH_BOOK_SALE_CATEGORIES,
  formatMoney,
  type CashBookKind,
} from "@/lib/cash-book/totals";
import { parseCashBookVoiceEntry } from "@/lib/cash-book/voice-entry";
import { decideApprovalRequest } from "@/app/dashboard/approval-actions";
import { canDecideApprovals } from "@/lib/approvals/payloads";
import { isProductCreationCommand, parseProductDraft, type SpokenProductDraft } from "../../apps/mobile/src/lib/spoken-product-parser";
import { speechRecognitionLang } from "@/lib/speech/pick-voice";
import { speakXiavText, stopXiavSpeech, sunbirdSpeechConfigured, transcribeRecordedSpeech } from "@/lib/speech/play-xiav-speech";
import { useI18n } from "@/components/i18n-provider";
import { resolveVoiceApprovalCommand } from "@/lib/approvals/voice-decision";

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
    name: "Sales helper",
    symbol: "↗",
    description: "Helps you follow up with customers and see what sold.",
    tasks: ["Customer follow-up", "Price quotes", "Sales summary"],
  },
  {
    name: "Marketing helper",
    symbol: "◇",
    description: "Writes adverts from the products you actually sell.",
    tasks: ["Advert drafts", "Local language", "Campaign ideas"],
  },
  {
    name: "Stock helper",
    symbol: "▦",
    description: "Tells you what is running low and what you still have.",
    tasks: ["Stock check", "Low stock", "Stock notes"],
  },
  {
    name: "Money helper",
    symbol: "◈",
    description: "Explains money in, money out and what you kept.",
    tasks: ["Daily money", "Expenses", "What you kept"],
  },
  {
    name: "Customer helper",
    symbol: "◎",
    description: "Helps you answer customers and check their orders.",
    tasks: ["Customer replies", "Order updates", "Problem notes"],
  },
  {
    name: "Daily helper",
    symbol: "⌘",
    description: "Gives a short summary of how the shop is doing.",
    tasks: ["Daily summary", "Orders", "Next steps"],
  },
];

type WorkspaceChoice = { id: string; name: string; role: string; default_currency: string };
type CashBookDraft = {
  organizationId: string;
  workspaceName: string;
  currency: string;
  kind: CashBookKind;
  amount: string;
  description: string;
  category: string;
};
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

export function CommandCentre({
  workspaces,
  products,
  initialCommand = "",
}: {
  workspaces: WorkspaceChoice[];
  products: AgentProductChoice[];
  initialCommand?: string;
}) {
  const { locale, t } = useI18n();
  const [command, setCommand] = useState(initialCommand);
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
  const [cashBookDraft, setCashBookDraft] = useState<CashBookDraft | null>(null);
  const [savingCashBook, setSavingCashBook] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const [pendingActionRequests, setPendingActionRequests] = useState<Array<{ id: string; title: string; actionType: string; explanation: string }>>([]);
  const [decidingApprovalId, setDecidingApprovalId] = useState("");
  const [paymentUrl, setPaymentUrl] = useState("");
  const activeStopRef = useRef<(() => void) | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const keepListeningRef = useRef(false);
  const finalTranscriptRef = useRef<string[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => {
    keepListeningRef.current = false;
    activeStopRef.current?.();
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
    recognitionRef.current = null;
  }, []);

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

  async function confirmCashBookEntry() {
    if (!cashBookDraft || savingCashBook) return;
    const amount = Number(cashBookDraft.amount);
    const description = cashBookDraft.description.trim();
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
      setNotice("Enter a valid amount before saving this money record.");
      return;
    }
    if (!description || description.length > 180) {
      setNotice("Add a short description of what the money was for.");
      return;
    }

    setSavingCashBook(true);
    setNotice("Saving the money record you approved…");
    try {
      const result = await recordCashBookEntry({
        organizationId: cashBookDraft.organizationId,
        kind: cashBookDraft.kind,
        amount,
        description,
        category: cashBookDraft.category,
      });
      setReply(result.message);
      setNotice(result.message);
      if (result.ok) {
        setCashBookDraft(null);
        setCommand("");
        if (usedVoice) void speakCleanText(result.message);
      }
    } catch {
      setNotice("XiAV could not save that money record. Nothing was changed.");
    } finally {
      setSavingCashBook(false);
    }
  }

  function toggleReplySpeech() {
    if (speaking) {
      stopXiavSpeech();
      setSpeaking(false);
      return;
    }

    if (!reply.trim()) return;
    void speakCleanText(reply);
  }

  async function speakCleanText(text: string) {
    setSpeaking(true);
    const result = await speakXiavText(text, locale);
    if (!result.spoken) setNotice(t("talk.speakFailed"));
    else if (result.fallbackNote) {
      setNotice(locale === "lg" ? t("talk.lugandaVoice") : t("talk.swahiliVoiceMissing"));
    }
    setSpeaking(false);
  }

  async function startListening() {
    if (typeof window === "undefined") return;

    if (listening) {
      keepListeningRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      activeStopRef.current?.();
      return;
    }

    if (workspaces.length === 0) {
      setNotice("Set up a business first, then XiAV can help you.");
      return;
    }
    if (workspaces.length > 1 && !selectedWorkspaceId) {
      setNotice("Choose a business above before speaking to XiAV. Your information stays separate for each business.");
      return;
    }

    const useSunbird = (locale === "lg" || locale === "sw") && await sunbirdSpeechConfigured();
    if (useSunbird && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onstop = () => {
          if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
          stopTimerRef.current = null;
          activeStopRef.current = null;
          keepListeningRef.current = false;
          setListening(false);
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          setNotice(t("talk.transcribing"));
          void transcribeRecordedSpeech(blob, locale).then((text) => {
            if (text) {
              setCommand(text);
              setUsedVoice(true);
              setNotice("I heard you. XiAV is preparing your request…");
              void processCommand(text, true);
            } else {
              setNotice(locale === "lg" ? t("talk.lugandaVoice") : t("talk.voiceStopped"));
            }
          }).catch(() => setNotice(t("talk.voiceStopped")));
        };
        setNotice(t("talk.recording"));
        keepListeningRef.current = true;
        setListening(true);
        recorder.start();
        activeStopRef.current = () => {
          if (recorder.state === "recording") recorder.stop();
        };
        stopTimerRef.current = window.setTimeout(() => {
          setNotice("Voice input reached its 90-second limit. Processing what XiAV heard…");
          activeStopRef.current?.();
        }, 90_000);
      } catch {
        keepListeningRef.current = false;
        setListening(false);
        setNotice(t("talk.micBlocked"));
      }
      return;
    }

    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      setNotice(locale === "lg" ? t("talk.lugandaVoice") : t("talk.voiceUnsupported"));
      return;
    }

    const recognition = new SpeechRecognitionApi();
    let usedEnglishFallback = false;
    recognitionRef.current = recognition;
    finalTranscriptRef.current = [];
    recognition.lang = speechRecognitionLang(locale);
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result?.isFinal) continue;
        const phrase = result[0]?.transcript?.trim();
        if (phrase && finalTranscriptRef.current[finalTranscriptRef.current.length - 1] !== phrase) {
          finalTranscriptRef.current.push(phrase);
        }
      }

      const interimText = results
        .filter((result) => !result.isFinal)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      const displayedText = [finalTranscriptRef.current.join(" "), interimText]
        .filter(Boolean)
        .join(" ")
        .trim();
      if (displayedText) {
        setCommand(displayedText.slice(0, 1000));
        setUsedVoice(true);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "language-not-supported" && locale === "en" && !usedEnglishFallback) {
        usedEnglishFallback = true;
        recognition.lang = "en-US";
        setNotice("Switching to standard English speech recognition for this phone…");
        return;
      }
      if (event.error === "language-not-supported") {
        keepListeningRef.current = false;
        if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        setNotice(t("talk.voiceUnsupported"));
      } else if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        keepListeningRef.current = false;
        if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        setNotice(t("talk.micBlocked"));
        return;
      }
      if (event.error === "no-speech") {
        setNotice("Still listening. Speak when you are ready, then tap the microphone to finish.");
      } else if (event.error !== "aborted") {
        setNotice(t("talk.voiceStopped") + " XiAV will keep listening while the microphone is active.");
      }
    };
    recognition.onend = () => {
      if (keepListeningRef.current) {
        if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          if (!keepListeningRef.current) return;
          try {
            recognition.start();
          } catch {
            restartTimerRef.current = window.setTimeout(() => {
              if (!keepListeningRef.current) return;
              try { recognition.start(); } catch {
                keepListeningRef.current = false;
                if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
                stopTimerRef.current = null;
                activeStopRef.current = null;
                recognitionRef.current = null;
                setListening(false);
                setNotice(t("talk.voiceStopped"));
              }
            }, 500);
          }
        }, 300);
        return;
      }

      if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
      activeStopRef.current = null;
      recognitionRef.current = null;
      setListening(false);
      const spokenText = finalTranscriptRef.current.join(" ").trim().slice(0, 1000);
      if (spokenText) {
        setCommand(spokenText);
        setNotice("I heard you. XiAV is preparing your request…");
        void processCommand(spokenText, true);
      } else {
        setNotice(t("talk.noHear"));
      }
    };

    setNotice("Listening… speak naturally. Tap the microphone again when you finish.");
    keepListeningRef.current = true;
    setListening(true);
    activeStopRef.current = () => {
      keepListeningRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      try { recognition.stop(); } catch {
        if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        const spokenText = finalTranscriptRef.current.join(" ").trim().slice(0, 1000);
        if (spokenText) void processCommand(spokenText, true);
        else setNotice(t("talk.noHear"));
      }
    };
    try {
      recognition.start();
      stopTimerRef.current = window.setTimeout(() => {
        setNotice("Voice input reached its 90-second limit. Processing what XiAV heard…");
        activeStopRef.current?.();
      }, 90_000);
    } catch {
      keepListeningRef.current = false;
      if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
      activeStopRef.current = null;
      recognitionRef.current = null;
      setListening(false);
      setNotice(locale === "lg" ? t("talk.lugandaVoice") : t("talk.micFailed"));
    }
  }

  async function processCommand(commandText: string = command, fromVoice: boolean = usedVoice) {
    const text = commandText.trim();
    if (!text || running) return;
    stopXiavSpeech();
    setSpeaking(false);

    // A spoken approval is resolved only against the pending actions currently
    // displayed in this workspace. Multiple requests are never guessed.
    const voiceApproval = fromVoice ? resolveVoiceApprovalCommand(text, pendingActionRequests) : null;
    if (voiceApproval) {
      setCommand("");
      if (voiceApproval.kind === "decision") {
        void decidePreparedAction(voiceApproval.approvalId, voiceApproval.decision);
        return;
      }
      if (voiceApproval.kind === "confirm-required") {
        const confirmation = "This will create a payment link for " + voiceApproval.title +
          ". It will not charge the customer or send the link. To proceed, say: confirm payment link. To stop, say: reject.";
        setReply(confirmation);
        setNotice("Payment link needs a second, explicit voice confirmation.");
        void speakCleanText(confirmation);
        return;
      }
      const message = voiceApproval.kind === "ambiguous"
        ? "You have more than one action waiting. Please review the actions and choose one before approving."
        : "There is no matching pending action to approve or reject. Ask XiAV to prepare the action first.";
      setReply(message);
      setNotice(message);
      void speakCleanText(message);
      return;
    }

    setPendingActionRequests([]);
    setPaymentUrl("");

    const proposedCashEntry = parseCashBookVoiceEntry(text);
    if (proposedCashEntry) {
      const workspace = workspaces.find((item) => item.id === selectedWorkspaceId) ??
        (workspaces.length === 1 ? workspaces[0] : null);
      if (!workspace) {
        setNotice("Choose which business this money record belongs to, then repeat the request.");
        return;
      }
      if (!["owner", "admin", "manager", "staff"].includes(workspace.role)) {
        setNotice("This account can view money records but cannot add new ones.");
        return;
      }
      setCashBookDraft({
        organizationId: workspace.id,
        workspaceName: workspace.name,
        currency: workspace.default_currency,
        kind: proposedCashEntry.kind,
        amount: String(proposedCashEntry.amount),
        description: proposedCashEntry.description,
        category: "",
      });
      setCustomerDraft(null);
      setProductDraft(null);
      setStockDraft(null);
      setReply("");
      const summary = "I prepared a " + proposedCashEntry.kind + " record for " +
        proposedCashEntry.description + ", amount " + formatMoney(proposedCashEntry.amount, workspace.default_currency) +
        ". Nothing has been saved yet. Review and confirm it. This does not mark an order as paid or verify a Mobile Money transfer.";
      setNotice("Review the money record. XiAV will save it only after you confirm.");
      if (fromVoice) void speakCleanText(summary);
      return;
    }

    if (isProductCreationCommand(text)) {
      const proposedProduct = parseProductDraft(text);
      if (!proposedProduct) {
        setNotice("Try: add product Matooke, unit bunch, price 36000, opening stock 100. You can also say the product code, cost and reorder level.");
        return;
      }
      if (workspaces.length === 0) {
        setNotice("Save your business name first, then you can add products.");
        return;
      }
      const workspaceId = selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : "");
      if (!workspaceId) {
        setNotice("Choose which business this product belongs to.");
        return;
      }
      setProductDraft(proposedProduct);
      setCustomerDraft(null);
      setStockDraft(null);
      setSelectedWorkspaceId(workspaceId);
      setReply("");
      setNotice("Review the product details and approve. XiAV will save the product and opening stock together.");
      if (fromVoice) void speakCleanText("I prepared " + proposedProduct.name + ". Review the details below, then confirm to save the product and opening stock.");
      return;
    }
    if (/^(?:please\s+)?(?:receive|record)\s+stock\b/i.test(text)) {
      setCustomerDraft(null);
      setProductDraft(null);
      setStockDraft(null);
      const proposedStock = parseStockDraft(text);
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
      if (fromVoice) void speakCleanText("I found " + matches.map((product) => product.name).join(" or ") + " for the stock receipt. Review the quantity and product below, then confirm.");
      return;
    }

    const proposedCustomer = parseCustomerDraft(text);
    if (/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\b/i.test(text)) {
      setStockDraft(null);
      setProductDraft(null);
      if (!proposedCustomer) {
        setNotice("Try: add customer Jane Doe, phone 07..., email jane@example.com.");
        return;
      }
      if (workspaces.length === 0) {
        setNotice("Save your business name first, then you can add customers.");
        return;
      }
      setCustomerDraft(proposedCustomer);
      setSelectedWorkspaceId(selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : ""));
      const customerReview = "I prepared a customer record for " + proposedCustomer.name + ". Review the details below, then confirm to save it.";
      setReply(customerReview);
      setNotice("Review the customer details and approve before XiAV saves anything.");
      if (fromVoice) void speakCleanText(customerReview);
      return;
    }

    const workspaceId = selectedWorkspaceId || (workspaces.length === 1 ? workspaces[0].id : "");
    if (!workspaceId) {
      setNotice(workspaces.length
        ? "Choose which business this question is about."
        : "Save your business name first, then XiAV can check your records.");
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
        body: JSON.stringify({ message: text, workspaceId, voiceMode: fromVoice, locale }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; message?: string; error?: string; toolsUsed?: string[]; pendingApprovals?: Array<{ id: string; title: string; actionType: string; explanation: string }> }
        | null;

      if (!response.ok || !result?.ok) {
        setNotice(result?.error || "XiAV could not answer just now. Please try again.");
        return;
      }

      const nextReply = result.message || "XiAV finished, but there is no written answer yet.";
      const approvals = Array.isArray(result.pendingApprovals) ? result.pendingApprovals : [];
      setPendingActionRequests(approvals);
      const pendingCount = approvals.length;
      const spokenReply = pendingCount
        ? nextReply + " I have prepared " + pendingCount + " action" + (pendingCount === 1 ? "" : "s") + " for your approval. Review the details below and approve or reject them here."
        : nextReply;
      setReply(spokenReply);
      setNotice(pendingCount
        ? "Review the prepared action below. Nothing has changed yet."
        : "Answer ready. No business records were changed.");
      if (fromVoice) void speakCleanText(spokenReply);
    } catch {
      setNotice("XiAV could not reach its AI reasoning service. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  function reviewCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!command.trim()) {
      // Make the primary Ask XiAV action voice-first: tapping it with an
      // empty request starts listening instead of silently doing nothing.
      void startListening();
      return;
    }
    void processCommand(command, usedVoice);
  }

  async function decidePreparedAction(approvalId: string, decision: "approved" | "rejected") {
    if (decidingApprovalId) return;
    setDecidingApprovalId(approvalId);
    setNotice(decision === "approved" ? "XiAV is carrying out the action you approved…" : "Rejecting the prepared action…");
    try {
      const result = await decideApprovalRequest({ approvalId, decision });
      setReply(result.message);
      const actionWasClosed = result.ok || result.message.includes("marked failed");
      if (actionWasClosed) {
        setPendingActionRequests((current) => current.filter((item) => item.id !== approvalId));
      }
      if (result.paymentUrl) {
        setPaymentUrl(result.paymentUrl);
        setNotice("Your payment link is ready. XiAV has not sent it to the customer.");
      } else {
        setNotice(result.message);
      }
      if (usedVoice) void speakCleanText(result.message + (result.paymentUrl ? " Your payment link is ready. It has not been sent to the customer." : ""));
    } catch {
      setNotice("XiAV could not confirm the approval result. Refresh the page before trying again.");
    } finally {
      setDecidingApprovalId("");
    }
  }

  async function copyPaymentUrl() {
    if (!paymentUrl) return;
    try {
      await navigator.clipboard.writeText(paymentUrl);
      setNotice("Payment link copied. You can now share it with your customer.");
    } catch {
      setNotice("Copy was blocked by this browser. Select the payment link and copy it manually.");
    }
  }

  const currentWorkspaceRole = workspaces.find((workspace) => workspace.id === selectedWorkspaceId)?.role ?? "";
  const canApprovePreparedActions = canDecideApprovals(currentWorkspaceRole);

  return (
    <section className="ai-team-section" aria-labelledby="ai-team-title">
      <div className="ai-team-heading">
        <div>
          <p className="eyebrow">{t("talk.helpersEyebrow")}</p>
          <h2 id="ai-team-title">{t("talk.title")}</h2>
          <p className="muted">{t("talk.helpersHelp")}</p>
        </div>
        <span className="agent-count">{t("talk.helperCount")}</span>
      </div>

      <div className="agent-grid">
        {agents.map((agent) => (
          <article className="agent-card" key={agent.name}>
            <div className="agent-card-top">
              <span className="agent-symbol" aria-hidden="true">
                {agent.symbol}
              </span>
              <span className="agent-status">{agent.name === "Daily helper" ? "Can answer now" : agent.name === "Marketing helper" ? "Drafts for you to check" : agent.name === "Stock helper" || agent.name === "Customer helper" ? "Waits for your OK" : "Coming later"}</span>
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
          <strong>{t("talk.readyTitle")}</strong>
          <p>{t("talk.readyHelp")}</p>
        </div>
      </div>

      <section className="voice-panel" aria-labelledby="voice-panel-title">
        <div className="voice-panel-copy">
          <p className="eyebrow">{t("talk.speakEyebrow")}</p>
          <h2 id="voice-panel-title">{t("talk.ask")}</h2>
          <p className="muted">{t("talk.speakHelp")}</p>
          {locale === "lg" ? <p className="muted">{t("talk.lugandaVoice")}</p> : null}
          {locale === "sw" ? <p className="muted">{t("talk.swahiliVoiceMissing")}</p> : null}
        </div>

        {workspaces.length > 1 && (
          <label className="customer-approval-field" htmlFor="xiav-agent-workspace">
            <span>{t("talk.whichBusiness")}</span>
            <select
              id="xiav-agent-workspace"
              value={selectedWorkspaceId}
              onChange={(event) => setSelectedWorkspaceId(event.target.value)}
              disabled={running}
            >
              <option value="">{t("cash.chooseBusiness")}</option>
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
              ))}
            </select>
          </label>
        )}
        {workspaces.length === 1 && (
          <p className="voice-permission-hint">{t("talk.usingBusiness")} <strong>{workspaces[0].name}</strong></p>
        )}
        <form className="voice-command-form" onSubmit={reviewCommand}>
          <label className="sr-only" htmlFor="xiav-command">
            {t("talk.yourRequest")}
          </label>
          <input
            id="xiav-command"
            value={command}
            onChange={(event) => { setCommand(event.target.value); setUsedVoice(false); }}
            placeholder={t("talk.placeholder")}
            maxLength={1000}
            disabled={running}
          />
          <button
            className={listening ? "mic-button mic-button-active" : "mic-button"}
            type="button"
            onClick={() => void startListening()}
            aria-label={listening ? t("talk.listeningVoice") : t("talk.startVoice")}
            aria-pressed={listening}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="2.5" width="6" height="12" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7" />
            </svg>
          </button>
          <button className="button button-primary command-review-button" type="submit" disabled={running}>
            {running ? t("common.working") : t("talk.ask")}
          </button>
        </form>
        <p className="voice-status" aria-live="polite">
          {notice || (listening ? "Listening… tap the microphone again when you finish." : t("talk.tapMic"))}
        </p>
        {pendingActionRequests.length > 0 && (
          <section className="customer-approval-panel" aria-label="Review actions prepared by XiAV">
            <p className="eyebrow">READY FOR YOUR OK</p>
            <h3>Review before XiAV acts</h3>
            <p className="customer-approval-copy">
              You can say “approve” or “reject” while XiAV is listening. Payment-link creation asks you to say “confirm payment link” as a second confirmation.
            </p>
            {pendingActionRequests.map((item) => (
              <article className="approval-request-card" key={item.id}>
                <h3>{item.title}</h3>
                <p>{item.explanation}</p>
                <small>{item.actionType.replaceAll("_", " ")}</small>
                <div className="customer-approval-actions">
                  {canApprovePreparedActions ? (
                    <>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={Boolean(decidingApprovalId)}
                        onClick={() => void decidePreparedAction(item.id, "rejected")}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={Boolean(decidingApprovalId)}
                        onClick={() => void decidePreparedAction(item.id, "approved")}
                      >
                        {decidingApprovalId === item.id ? "Working…" : item.actionType === "create_payment_link" ? "Approve & create link" : "Approve & continue"}
                      </button>
                    </>
                  ) : (
                    <a className="button button-secondary" href="/dashboard/approvals">Waiting for an owner or manager</a>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
        {paymentUrl && (
          <div className="public-store-result public-store-result-success" style={{ marginTop: 14 }}>
            <strong>Payment link ready</strong>
            <input aria-label="Customer payment link" readOnly value={paymentUrl} onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className="button button-primary" onClick={() => void copyPaymentUrl()}>Copy payment link</button>
            <p>Share this link with the customer. XiAV has not sent it automatically.</p>
          </div>
        )}
        {cashBookDraft && (
          <section className="customer-approval-panel" aria-label="Review cash-book entry">
            <p className="eyebrow">MONEY HELPER · CONFIRMATION REQUIRED</p>
            <h3>Review money record</h3>
            <p className="customer-approval-copy">
              This is an extra cash-book record for {cashBookDraft.workspaceName}. It does not mark an order as paid, verify an MTN or Airtel Money transfer, or change stock.
            </p>
            <div className="stock-product-match">
              <span>Record type</span>
              <strong>{cashBookDraft.kind === "sale" ? "Money in · Sale" : "Money out · Expense"}</strong>
            </div>
            <label className="customer-approval-field">
              <span>Amount ({cashBookDraft.currency})</span>
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                max="1000000000"
                step="0.01"
                value={cashBookDraft.amount}
                onChange={(event) => setCashBookDraft({ ...cashBookDraft, amount: event.target.value })}
              />
            </label>
            <label className="customer-approval-field">
              <span>What was it for?</span>
              <input
                value={cashBookDraft.description}
                maxLength={180}
                onChange={(event) => setCashBookDraft({ ...cashBookDraft, description: event.target.value })}
              />
            </label>
            <label className="customer-approval-field">
              <span>Category (optional)</span>
              <select
                value={cashBookDraft.category}
                onChange={(event) => setCashBookDraft({ ...cashBookDraft, category: event.target.value })}
              >
                <option value="">No category</option>
                {(cashBookDraft.kind === "sale" ? CASH_BOOK_SALE_CATEGORIES : CASH_BOOK_EXPENSE_CATEGORIES).map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <div className="customer-approval-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => { setCashBookDraft(null); setCommand(""); }}
                disabled={savingCashBook}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void confirmCashBookEntry()}
                disabled={savingCashBook || !cashBookDraft.amount.trim() || !(Number(cashBookDraft.amount) > 0) || !cashBookDraft.description.trim()}
              >
                {savingCashBook ? "Saving…" : "Confirm & save money record"}
              </button>
            </div>
          </section>
        )}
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
              <span>Product code (optional to change)</span>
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
            <p className="agent-reply" role="status">{reply}</p>
            <button type="button" className="agent-read-aloud-button" onClick={toggleReplySpeech}>
              {speaking ? t("today.stopSpeaking") : t("talk.hear")}
            </button>
            {notice.includes("Approvals") && (
              <a className="button button-secondary" href="/dashboard/approvals">{t("talk.seeOk")}</a>
            )}
          </div>
        )}
        <p className="voice-permission-hint">
          {t("talk.micHint")}
        </p>
      </section>
    </section>
  );
}
