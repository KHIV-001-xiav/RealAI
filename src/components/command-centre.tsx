"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createCustomerWithApproval, createProductWithApproval, recordReceivedStockWithApproval } from "@/app/dashboard/agent-actions";
import { recordCashBookEntry } from "@/app/dashboard/cash-book-actions";
import { recordVoiceSale } from "@/app/dashboard/sales-actions";
import { parseVoiceSaleCommand } from "@/lib/sales/voice-sale";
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
  selling_price: number;
  stock_quantity: number;
  stock_available: boolean;
  currency: string;
};
type VoiceSaleDraft = {
  requestKey: string;
  organizationId: string;
  workspaceName: string;
  currency: string;
  quantity: string;
  matches: AgentProductChoice[];
  selectedProductId: string;
  paymentStatus: "paid" | "unpaid";
  spokenAmount?: number;
};
type VoiceSaleQueueItem = {
  requestKey: string;
  organizationId: string;
  workspaceName: string;
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  currency: string;
  unitPrice: number;
  paymentStatus: "paid" | "unpaid";
  status: "pending" | "syncing" | "synced" | "failed";
  message?: string;
  orderNumber?: string;
  totalAmount?: number;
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
  userId,
  initialCommand = "",
}: {
  workspaces: WorkspaceChoice[];
  products: AgentProductChoice[];
  userId: string;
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
  const [voiceSaleDraft, setVoiceSaleDraft] = useState<VoiceSaleDraft | null>(null);
  const [voiceSaleQueue, setVoiceSaleQueue] = useState<VoiceSaleQueueItem[]>([]);
  const [voiceSaleStorageReady, setVoiceSaleStorageReady] = useState(false);
  const [savingVoiceSale, setSavingVoiceSale] = useState(false);
  const voiceSaleStorageKey = "xiav:voice-sales:" + userId;
  const voiceSaleQueueRef = useRef<VoiceSaleQueueItem[]>([]);
  const syncingVoiceSalesRef = useRef<Set<string>>(new Set());
  voiceSaleQueueRef.current = voiceSaleQueue;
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

  // The queue is private to the signed-in account and stays on this device
  // until the server confirms it. Only owner-approved entries are synchronised.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(voiceSaleStorageKey);
      if (raw) {
        const saved = JSON.parse(raw) as { queue?: VoiceSaleQueueItem[]; draft?: VoiceSaleDraft | null };
        setVoiceSaleQueue(Array.isArray(saved.queue) ? saved.queue : []);
        setVoiceSaleDraft(saved.draft ?? null);
        if (saved.draft?.organizationId) setSelectedWorkspaceId(saved.draft.organizationId);
      } else {
        setVoiceSaleQueue([]);
        setVoiceSaleDraft(null);
      }
    } catch {
      setNotice("XiAV could not restore this device's saved sale drafts. You can still prepare a new sale.");
    } finally {
      setVoiceSaleStorageReady(true);
    }
  }, [voiceSaleStorageKey]);

  useEffect(() => {
    if (!voiceSaleStorageReady) return;
    try {
      window.localStorage.setItem(voiceSaleStorageKey, JSON.stringify({
        queue: voiceSaleQueue,
        draft: voiceSaleDraft,
      }));
    } catch {
      setNotice("This device could not save the offline sale queue. Keep XiAV open until the sale synchronises.");
    }
  }, [voiceSaleStorageKey, voiceSaleStorageReady, voiceSaleQueue, voiceSaleDraft]);

  async function syncVoiceSale(item: VoiceSaleQueueItem) {
    if (typeof window === "undefined" || !navigator.onLine) {
      setNotice("Sale approved and saved on this device. It has not yet been recorded in XiAV.");
      return;
    }
    if (syncingVoiceSalesRef.current.has(item.requestKey)) return;
    syncingVoiceSalesRef.current.add(item.requestKey);
    setVoiceSaleQueue((current) => current.map((entry) =>
      entry.requestKey === item.requestKey ? { ...entry, status: "syncing", message: "Synchronising sale…" } : entry
    ));
    try {
      const result = await recordVoiceSale({
        organizationId: item.organizationId,
        requestKey: item.requestKey,
        productId: item.productId,
        quantity: item.quantity,
        paymentStatus: item.paymentStatus,
      });
      setVoiceSaleQueue((current) => current.map((entry) =>
        entry.requestKey === item.requestKey
          ? {
              ...entry,
              status: result.ok ? "synced" : result.retryable ? "pending" : "failed",
              message: result.message,
              ...(result.orderNumber ? { orderNumber: result.orderNumber } : {}),
              ...(typeof result.totalAmount === "number"
                ? { totalAmount: result.totalAmount, unitPrice: result.totalAmount / entry.quantity }
                : {}),
              ...(typeof result.currency === "string" ? { currency: result.currency } : {}),
            }
          : entry
      ));
      setNotice(result.message);
      setReply(result.message);
      if (result.ok && usedVoice) void speakCleanText(result.message);
    } catch {
      setVoiceSaleQueue((current) => current.map((entry) =>
        entry.requestKey === item.requestKey
          ? { ...entry, status: "pending", message: "Connection interrupted. Waiting to synchronise when you reconnect." }
          : entry
      ));
      setNotice("Connection interrupted. Your approved sale is safe on this device and is waiting to synchronise.");
    } finally {
      syncingVoiceSalesRef.current.delete(item.requestKey);
    }
  }

  useEffect(() => {
    if (!voiceSaleStorageReady) return;
    const syncPending = () => {
      for (const item of voiceSaleQueueRef.current.filter((entry) => entry.status === "pending")) {
        void syncVoiceSale(item);
      }
    };
    window.addEventListener("online", syncPending);
    if (navigator.onLine) syncPending();
    return () => window.removeEventListener("online", syncPending);
  }, [voiceSaleStorageReady, voiceSaleStorageKey]);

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

  async function approveVoiceSale() {
    if (!voiceSaleDraft || savingVoiceSale) return;
    const product = voiceSaleDraft.matches.find((item) => item.id === voiceSaleDraft.selectedProductId);
    const quantity = Number(voiceSaleDraft.quantity);
    if (!product) {
      setNotice("Choose the catalogue product that matches this sale.");
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000 ||
        Math.round(quantity * 1000) !== quantity * 1000) {
      setNotice("Enter a valid quantity with no more than three decimal places.");
      return;
    }
    const role = workspaces.find((item) => item.id === voiceSaleDraft.organizationId)?.role ?? "";
    if (!canDecideApprovals(role)) {
      setNotice("Only the business owner, admin or manager can approve and record a sale.");
      return;
    }
    const queued: VoiceSaleQueueItem = {
      requestKey: voiceSaleDraft.requestKey,
      organizationId: voiceSaleDraft.organizationId,
      workspaceName: voiceSaleDraft.workspaceName,
      productId: product.id,
      productName: product.name,
      quantity,
      unit: product.unit,
      currency: product.currency,
      unitPrice: product.selling_price,
      paymentStatus: voiceSaleDraft.paymentStatus,
      status: "pending",
      message: "Approved. Waiting to synchronise.",
    };
    setSavingVoiceSale(true);
    setVoiceSaleDraft(null);
    setVoiceSaleQueue((current) => [...current.filter((item) => item.requestKey !== queued.requestKey), queued]);
    setCommand("");
    if (!navigator.onLine) {
      setNotice("Sale approved and saved offline. It is pending synchronisation and has not yet changed your business records.");
      setReply("Your sale is safely saved on this device. XiAV will synchronise it when the connection returns.");
    } else {
      setNotice("Sale approved. XiAV is synchronising the order and inventory records…");
      await syncVoiceSale(queued);
    }
    setSavingVoiceSale(false);
  }

  async function confirmCashBookEntry() {
    if (!cashBookDraft || savingCashBook) return;
    const amount = Number(cashBookDraft.amount);
    const description = cashBookDraft.description.trim();
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
      setNotice(t("talk.moneyDraftInvalidAmount"));
      return;
    }
    if (!description || description.length > 180) {
      setNotice(t("talk.moneyDraftInvalidDescription"));
      return;
    }

    setSavingCashBook(true);
    setNotice(t("talk.moneyDraftSavingNotice"));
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
      setNotice(t("talk.moneyDraftSaveError"));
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

    // A spoken confirmation may approve the sale currently shown for review.
    // When other approval requests are also waiting, keep the normal ambiguity
    // guard rather than guessing which action the owner intended.
    if (fromVoice && voiceSaleDraft && pendingActionRequests.length === 0 &&
        /^(?:yes|approve|confirm|approve sale|confirm sale|record it|go ahead)$/i.test(text)) {
      setCommand("");
      void approveVoiceSale();
      return;
    }
    if (fromVoice && voiceSaleDraft && pendingActionRequests.length === 0 &&
        /^(?:no|reject|cancel|cancel sale|discard sale)$/i.test(text)) {
      setCommand("");
      setVoiceSaleDraft(null);
      const message = "Sale draft cancelled. No business records were changed.";
      setNotice(message);
      setReply(message);
      void speakCleanText(message);
      return;
    }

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

    const activeWorkspace = workspaces.find((item) => item.id === selectedWorkspaceId) ??
      (workspaces.length === 1 ? workspaces[0] : null);
    const saleProducts = activeWorkspace
      ? products.filter((product) => product.organization_id === activeWorkspace.id)
      : [];
    const proposedVoiceSale = parseVoiceSaleCommand(text, saleProducts);
    if (proposedVoiceSale) {
      if (!activeWorkspace) {
        setNotice("Choose the business this sale belongs to, then say the sale again.");
        return;
      }
      if (!["owner", "admin", "manager", "staff"].includes(activeWorkspace.role)) {
        setNotice("Your workspace role is read-only. Ask the owner or manager to record this sale.");
        return;
      }
      if (!proposedVoiceSale.matches.length) {
        setNotice("I could not match “" + proposedVoiceSale.productPhrase + "” to an active catalogue product. Check the product name or add it first. No sale was recorded.");
        return;
      }
      const draft: VoiceSaleDraft = {
        requestKey: globalThis.crypto?.randomUUID?.() ?? ("sale-" + Date.now() + "-" + Math.random().toString(36).slice(2)),
        organizationId: activeWorkspace.id,
        workspaceName: activeWorkspace.name,
        currency: activeWorkspace.default_currency,
        quantity: String(proposedVoiceSale.quantity),
        matches: proposedVoiceSale.matches,
        selectedProductId: proposedVoiceSale.matches.length === 1 ? proposedVoiceSale.matches[0].id : "",
        paymentStatus: "unpaid",
        ...(typeof proposedVoiceSale.spokenAmount === "number" ? { spokenAmount: proposedVoiceSale.spokenAmount } : {}),
      };
      setSelectedWorkspaceId(activeWorkspace.id);
      setVoiceSaleDraft(draft);
      setCashBookDraft(null);
      setCustomerDraft(null);
      setProductDraft(null);
      setStockDraft(null);
      setReply("");
      setNotice("Sale prepared. Review the product, quantity and payment status. Nothing has changed yet.");
      if (fromVoice) {
        const selected = proposedVoiceSale.matches[0];
        void speakCleanText("I prepared a sale for " + proposedVoiceSale.quantity + " " + selected.unit + " of " + selected.name + ". Review it and approve to record the sale.");
      }
      return;
    }
    setVoiceSaleDraft(null);

    const proposedCashEntry = parseCashBookVoiceEntry(text);
    if (proposedCashEntry) {
      const workspace = workspaces.find((item) => item.id === selectedWorkspaceId) ??
        (workspaces.length === 1 ? workspaces[0] : null);
      if (!workspace) {
        setNotice(t("talk.moneyDraftChooseBusiness"));
        return;
      }
      if (!["owner", "admin", "manager", "staff"].includes(workspace.role)) {
        setNotice(t("talk.moneyDraftReadOnly"));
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
      const summary = t("talk.moneyDraftSpeechSummary", {
        description: proposedCashEntry.description,
        amount: formatMoney(proposedCashEntry.amount, workspace.default_currency),
      });
      setNotice(t("talk.moneyDraftReviewNotice"));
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
        {voiceSaleDraft && (
          <section className="customer-approval-panel stock-approval-panel" aria-label="Review voice sale">
            <p className="eyebrow">VOICE-TO-SALE · OWNER APPROVAL</p>
            <h3>Review this sale</h3>
            <p className="customer-approval-copy">
              Business: <strong>{voiceSaleDraft.workspaceName}</strong>. XiAV will use the saved catalogue price and verify stock again on the server before recording anything.
            </p>
            {voiceSaleDraft.matches.length > 1 ? (
              <label className="customer-approval-field">
                <span>Choose the product</span>
                <select
                  value={voiceSaleDraft.selectedProductId}
                  onChange={(event) => setVoiceSaleDraft({ ...voiceSaleDraft, selectedProductId: event.target.value })}
                >
                  <option value="">Choose a product</option>
                  {voiceSaleDraft.matches.map((product) => (
                    <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="stock-product-match">
                <span>Product</span>
                <strong>{voiceSaleDraft.matches[0].name}</strong>
                <small>{voiceSaleDraft.matches[0].sku} · {voiceSaleDraft.matches[0].unit}</small>
              </div>
            )}
            <label className="customer-approval-field">
              <span>Quantity ({voiceSaleDraft.matches.find((product) => product.id === voiceSaleDraft.selectedProductId)?.unit ?? "units"})</span>
              <input
                type="number"
                min="0.001"
                max="1000000000"
                step="0.001"
                value={voiceSaleDraft.quantity}
                onChange={(event) => setVoiceSaleDraft({ ...voiceSaleDraft, quantity: event.target.value })}
              />
            </label>
            {voiceSaleDraft.selectedProductId && (() => {
              const product = voiceSaleDraft.matches.find((item) => item.id === voiceSaleDraft.selectedProductId);
              if (!product) return null;
              const total = Number(voiceSaleDraft.quantity) * product.selling_price;
              return (
                <div className="stock-product-match">
                  <span>Saved price and estimated total</span>
                  <strong>{formatMoney(product.selling_price, product.currency)} per {product.unit}</strong>
                  <small>Estimated total: {formatMoney(total, product.currency)} · Last recorded stock: {product.stock_quantity} {product.unit}</small>
                  {typeof voiceSaleDraft.spokenAmount === "number" && Math.abs(voiceSaleDraft.spokenAmount - total) > 0.01 && (
                    <small>Price check: you said {formatMoney(voiceSaleDraft.spokenAmount, product.currency)}, but the saved catalogue price totals {formatMoney(total, product.currency)}. XiAV will use the saved catalogue price. Update the product price first if the spoken amount is the agreed price.</small>
                  )}
                  {!product.stock_available && <small>Stock could not be refreshed. XiAV will still validate the stock on the server before it records the sale.</small>}
                  {Number(voiceSaleDraft.quantity) > product.stock_quantity && product.stock_available && (
                    <small>Warning: this is more than the last recorded stock. XiAV will reject the sale if current stock is insufficient.</small>
                  )}
                </div>
              );
            })()}
            <label className="customer-approval-field">
              <span>Payment status</span>
              <select
                value={voiceSaleDraft.paymentStatus}
                onChange={(event) => setVoiceSaleDraft({ ...voiceSaleDraft, paymentStatus: event.target.value as "paid" | "unpaid" })}
              >
                <option value="paid">Paid now (mark as received)</option>
                <option value="unpaid">Unpaid / customer credit</option>
              </select>
              <small>“Paid” is your manual confirmation. XiAV does not treat it as a verified mobile-money or bank settlement.</small>
            </label>
            <div className="customer-approval-actions">
              <button type="button" className="button button-secondary" onClick={() => setVoiceSaleDraft(null)} disabled={savingVoiceSale}>Cancel</button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void approveVoiceSale()}
                disabled={savingVoiceSale || !voiceSaleStorageReady || !voiceSaleDraft.selectedProductId || !(Number(voiceSaleDraft.quantity) > 0)}
              >
                {savingVoiceSale ? "Saving…" : "Approve and record sale"}
              </button>
            </div>
            <p className="voice-permission-hint">No business records change until an owner or manager approves this sale.</p>
          </section>
        )}
        {voiceSaleQueue.length > 0 && (
          <section className="customer-approval-panel" aria-label="Voice sale synchronisation queue">
            <p className="eyebrow">OFFLINE-SAFE CAPTURE</p>
            <h3>Sale synchronisation</h3>
            {voiceSaleQueue.map((item) => (
              <article className="approval-request-card" key={item.requestKey}>
                <h3>{item.productName} · {item.quantity} {item.unit}</h3>
                <p>{item.workspaceName} · {formatMoney(item.unitPrice * item.quantity, item.currency)}</p>
                <small>
                  {item.status === "pending" ? "Pending synchronisation — not yet recorded" :
                    item.status === "syncing" ? "Synchronising…" :
                    item.status === "synced" ? "Synchronised — " + (item.orderNumber ?? "order confirmed") :
                    "Needs attention — not recorded"}
                </small>
                {item.message && <p>{item.message}</p>}
                {item.status === "pending" && (
                  <button type="button" className="button button-secondary" onClick={() => void syncVoiceSale(item)} disabled={savingVoiceSale}>
                    Retry synchronisation
                  </button>
                )}
                {item.status === "failed" && (
                  <button type="button" className="button button-secondary" onClick={() => setVoiceSaleQueue((current) => current.filter((entry) => entry.requestKey !== item.requestKey))}>
                    Remove failed sale
                  </button>
                )}
              </article>
            ))}
          </section>
        )}
        {cashBookDraft && (
          <section className="customer-approval-panel" aria-label="Review cash-book entry">
            <p className="eyebrow">MONEY HELPER · CONFIRMATION REQUIRED</p>
            <h3>{t("talk.moneyDraftTitle")}</h3>
            <p className="customer-approval-copy">
              {t("talk.moneyDraftHelp")} Business: <strong>{cashBookDraft.workspaceName}</strong>
            </p>
            <div className="stock-product-match">
              <span>Record type</span>
              <strong>{cashBookDraft.kind === "sale" ? t("talk.moneyDraftSale") : t("talk.moneyDraftExpense")}</strong>
            </div>
            <label className="customer-approval-field">
              <span>{t("talk.moneyDraftAmount", { currency: cashBookDraft.currency })}</span>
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
              <span>{t("talk.moneyDraftDescription")}</span>
              <input
                value={cashBookDraft.description}
                maxLength={180}
                onChange={(event) => setCashBookDraft({ ...cashBookDraft, description: event.target.value })}
              />
            </label>
            <label className="customer-approval-field">
              <span>{t("talk.moneyDraftCategory")}</span>
              <select
                value={cashBookDraft.category}
                onChange={(event) => setCashBookDraft({ ...cashBookDraft, category: event.target.value })}
              >
                <option value="">{t("talk.moneyDraftNoCategory")}</option>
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
                {t("talk.moneyDraftCancel")}
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void confirmCashBookEntry()}
                disabled={savingCashBook || !cashBookDraft.amount.trim() || !(Number(cashBookDraft.amount) > 0) || !cashBookDraft.description.trim()}
              >
                {savingCashBook ? t("talk.moneyDraftSaving") : t("talk.moneyDraftConfirm")}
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
