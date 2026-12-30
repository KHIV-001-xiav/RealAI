import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { ActionButton, Badge, Panel, palette } from "./ui";
import { isProductCreationCommand, parseProductDraft, type SpokenProductDraft } from "../lib/spoken-product-parser";
import { pickNaturalVoice, speechPlaybackOptions } from "../../../../src/lib/speech/pick-voice";
import { toSpokenText } from "../../../../src/lib/speech/to-spoken-text";
import { formatMoney, resolveCurrency } from "../../../../src/lib/cash-book/totals";
import { resolveVoiceApprovalCommand } from "../../../../src/lib/approvals/voice-decision";

type Workspace = { id: string; name: string; default_currency: string; role: string };
type Product = { id: string; name: string; sku: string; category: string | null; unit: string; selling_price: number; reorder_level: number };
type Customer = { id: string; name: string; business_name: string | null; phone: string | null; email: string | null };
type Order = { id: string; order_number: string; status: string; payment_status: string; total_amount: number; currency: string; created_at: string };
type CustomerDraft = { name: string; businessName: string; phone: string; email: string };

type Props = {
  workspace: Workspace;
  accessToken: string;
  apiBaseUrl?: string;
  products: Product[];
  customers: Customer[];
  orders: Order[];
  stock: Record<string, number>;
  onPrepareProduct: (draft: SpokenProductDraft) => void;
  onPrepareCustomer: (draft: CustomerDraft) => void;
  onPrepareStock: (product: Product, quantity: number) => void;
  onOpenApprovals: () => void;
  onChanged?: () => void | Promise<void>;
};

const fmt = (value: number, currency: string) =>
  formatMoney(Number(value) || 0, resolveCurrency(currency));

const canWrite = (role: string) => ["owner", "admin", "manager", "staff"].includes(role);
const canManage = (role: string) => ["owner", "admin", "manager"].includes(role);

function parseCustomer(command: string): CustomerDraft | null {
  const match = command.trim().match(/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\s+(.+)$/i);
  if (!match) return null;
  const parts = match[1].split(/[,;]+/).map((part) => part.trim()).filter(Boolean);
  const draft: CustomerDraft = { name: parts.shift() ?? "", businessName: "", phone: "", email: "" };
  for (const part of parts) {
    const field = part.match(/^(phone|tel|email|business|company)(?:\s+name)?\s*[:=]?\s*(.+)$/i);
    if (!field) continue;
    const value = field[2].trim();
    if (field[1].toLowerCase() === "phone" || field[1].toLowerCase() === "tel") draft.phone = value;
    else if (field[1].toLowerCase() === "email") draft.email = value;
    else draft.businessName = value;
  }
  if (draft.name.length < 2 || draft.name.length > 160) return null;
  return draft;
}

export function VoiceAssistant({
  workspace,
  accessToken,
  apiBaseUrl,
  products,
  customers,
  orders,
  stock,
  onPrepareProduct,
  onPrepareCustomer,
  onPrepareStock,
  onOpenApprovals,
  onChanged,
}: Props) {
  const [command, setCommand] = useState("");
  const [pendingVoiceCommand, setPendingVoiceCommand] = useState("");
  const [reply, setReply] = useState("");
  const [notice, setNotice] = useState("Tap the microphone and speak. You can review the words before running the request.");
  const [listening, setListening] = useState(false);
  const [running, setRunning] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [stockMatches, setStockMatches] = useState<Product[]>([]);
  const [stockQuantity, setStockQuantity] = useState(0);
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);
  const [pendingActionRequests, setPendingActionRequests] = useState<Array<{ id: string; title: string; actionType: string }>>([]);
  const [decidingApprovalId, setDecidingApprovalId] = useState("");
  const [approvalHistoryAvailable, setApprovalHistoryAvailable] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState("");
  const keepListeningRef = useRef(false);
  const speechLanguageRef = useRef("en-UG");
  const currentSessionTranscriptRef = useRef("");
  const completedTranscriptRef = useRef<string[]>([]);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearListeningTimers = () => {
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    if (maxListenTimerRef.current) clearTimeout(maxListenTimerRef.current);
    restartTimerRef.current = null;
    maxListenTimerRef.current = null;
  };

  const startNativeRecognition = () => {
    try {
      ExpoSpeechRecognitionModule.start({
        lang: speechLanguageRef.current,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        addsPunctuation: true,
        contextualStrings: ["XiAV", "inventory", "stock", "UGX", "customer", "orders", "supplier", "reorder", "purchase order", "SKU", "sales", "cash", "payment", "balance"],
        androidAudioFocus: true,
        iosTaskHint: "dictation",
      });
    } catch {
      keepListeningRef.current = false;
      clearListeningTimers();
      setListening(false);
      setNotice("The microphone could not continue. Check app permissions and try again.");
    }
  };

  useEffect(() => {
    let startSub: { remove: () => void } | undefined;
    let endSub: { remove: () => void } | undefined;
    let resultSub: { remove: () => void } | undefined;
    let errorSub: { remove: () => void } | undefined;
    try {
      startSub = ExpoSpeechRecognitionModule.addListener("start", () => {
        setListening(true);
        setNotice("Listening… speak naturally. Tap the microphone again when you finish.");
      });
      endSub = ExpoSpeechRecognitionModule.addListener("end", () => {
        const sessionText = currentSessionTranscriptRef.current.trim();
        if (sessionText && completedTranscriptRef.current[completedTranscriptRef.current.length - 1] !== sessionText) {
          completedTranscriptRef.current.push(sessionText);
        }
        currentSessionTranscriptRef.current = "";

        if (keepListeningRef.current) {
          setNotice("Still listening. Keep speaking, or tap the microphone again to finish.");
          restartTimerRef.current = setTimeout(() => {
            if (keepListeningRef.current) startNativeRecognition();
          }, 350);
          return;
        }

        clearListeningTimers();
        setListening(false);
        const finalTranscript = completedTranscriptRef.current.join(" ").trim().slice(0, 1000);
        if (finalTranscript) {
          setCommand(finalTranscript);
          setNotice("I heard you. Preparing your request automatically…");
          setPendingVoiceCommand(finalTranscript);
        } else {
          setNotice("I did not hear anything clearly. Tap the microphone and try again.");
        }
      });
      resultSub = ExpoSpeechRecognitionModule.addListener("result", (event) => {
        const results = Array.from(event.results ?? []);
        const transcript = results.map((item) => item.transcript ?? "").join(" ").trim();
        if (!transcript) return;

        currentSessionTranscriptRef.current = transcript.slice(0, 1000);
        const fullTranscript = [...completedTranscriptRef.current, currentSessionTranscriptRef.current]
          .filter(Boolean)
          .join(" ")
          .slice(0, 1000);
        setCommand(fullTranscript);
      });
      errorSub = ExpoSpeechRecognitionModule.addListener("error", (event) => {
        const code = String(event.error ?? "");
        if (code === "language-not-supported" && speechLanguageRef.current === "en-UG") {
          speechLanguageRef.current = "en-US";
          setNotice("This phone does not support the regional English setting. XiAV is switching to standard English recognition.");
        } else if (code === "not-allowed" || code === "service-not-allowed" || code === "language-not-supported") {
          keepListeningRef.current = false;
          clearListeningTimers();
          setListening(false);
          const message = code === "not-allowed"
            ? "Microphone or speech permission was denied. Enable it in your phone settings to use voice."
            : "Speech recognition is not available on this device or for this language. You can type your request instead.";
          setNotice(message);
        } else if (code === "no-speech") {
          setNotice("Still listening. Speak when you are ready.");
        } else if (code !== "aborted") {
          setNotice("XiAV is reconnecting to speech recognition. Keep speaking when it resumes.");
        }
      });
    } catch {
      setNotice("Voice input needs an XiAV build with the speech module. You can type your request for now.");
    }
    return () => {
      keepListeningRef.current = false;
      clearListeningTimers();
      startSub?.remove();
      endSub?.remove();
      resultSub?.remove();
      errorSub?.remove();
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // Native recognizer may not have been initialised.
      }
      void Speech.stop();
    };
  }, []);

  const startListening = async () => {
    if (listening || keepListeningRef.current) {
      keepListeningRef.current = false;
      clearListeningTimers();
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    try {
      const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
      if (!available) {
        setNotice("Speech recognition is not available on this phone. Check that the system speech service is enabled, or type your request.");
        return;
      }
      await Speech.stop();
      setSpeaking(false);
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setNotice("XiAV needs microphone and speech-recognition permission before it can hear a request.");
        return;
      }
      setCommand("");
      setPendingVoiceCommand("");
      setReply("");
      setStockMatches([]);
      completedTranscriptRef.current = [];
      currentSessionTranscriptRef.current = "";
      speechLanguageRef.current = "en-UG";
      keepListeningRef.current = true;
      setListening(true);
      setNotice("Listening… speak naturally. Tap the microphone again when you finish.");
      startNativeRecognition();
      maxListenTimerRef.current = setTimeout(() => {
        if (!keepListeningRef.current) return;
        setNotice("Voice input reached its 90-second limit. Processing what XiAV heard…");
        keepListeningRef.current = false;
        ExpoSpeechRecognitionModule.stop();
      }, 90_000);
    } catch {
      keepListeningRef.current = false;
      clearListeningTimers();
      setListening(false);
      setNotice("The microphone could not start. Check app permissions and try again.");
    }
  };

  const speakApprovalMessage = (message: string) => {
    const spoken = toSpokenText(message);
    if (spoken) Speech.speak(spoken, { language: "en-UG", rate: 0.92 });
  };

  const decidePreparedAction = async (
    approvalId: string,
    decision: "approved" | "rejected",
    fromVoice: boolean,
  ) => {
    if (decidingApprovalId) return;
    if (!canManage(workspace.role)) {
      const message = "Only a business owner, administrator or manager can approve or reject this action.";
      setReply(message);
      setNotice(message);
      if (fromVoice) speakApprovalMessage(message);
      return;
    }

    const baseUrl = apiBaseUrl?.trim().replace(/\/+$/, "") ?? "";
    if (!baseUrl) {
      const message = "Approval decisions are not connected to this test build. Nothing has been changed, and XiAV will not send this request to production.";
      setReply(message);
      setNotice(message);
      if (fromVoice) speakApprovalMessage(message);
      return;
    }
    if (!accessToken) {
      const message = "Your sign-in session is missing. Sign in again before approving this action.";
      setReply(message);
      setNotice(message);
      if (fromVoice) speakApprovalMessage(message);
      return;
    }

    setDecidingApprovalId(approvalId);
    setNotice(decision === "approved" ? "XiAV is carrying out the action you approved…" : "Saving your rejection…");
    try {
      const endpoint = new URL(baseUrl);
      if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:") {
        throw new Error("Unsupported XiAV API URL");
      }
      const response = await fetch(endpoint.origin + "/api/approvals/decision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + accessToken,
        },
        body: JSON.stringify({ approvalId, decision }),
      });
      const result = await response.json().catch(() => null) as
        | { ok?: boolean; message?: string; paymentUrl?: string }
        | null;
      const message = result?.message || "XiAV could not complete that decision. Refresh approval history before trying again.";

      if (!response.ok || !result?.ok) {
        setReply(message);
        setNotice(message);
        if (message.includes("marked failed")) {
          setPendingActionRequests((current) => current.filter((item) => item.id !== approvalId));
          setPendingApprovalCount((count) => Math.max(0, count - 1));
          setApprovalHistoryAvailable(true);
        }
        if (fromVoice) speakApprovalMessage(message);
        return;
      }

      setPendingActionRequests((current) => current.filter((item) => item.id !== approvalId));
      setPendingApprovalCount((count) => Math.max(0, count - 1));
      setApprovalHistoryAvailable(true);
      if (result.paymentUrl) {
        setPaymentUrl(result.paymentUrl);
      }
      const completionMessage = result.paymentUrl
        ? message + " The payment link is ready, but XiAV has not sent it. Open approval history to share it with the customer."
        : message;
      setReply(completionMessage);
      setNotice(result.paymentUrl
        ? "Payment link ready. It has not been sent; open approval history to share it."
        : message);
      try {
        await onChanged?.();
      } catch {
        // The approval result remains authoritative even if the home screen refresh fails.
      }
      if (fromVoice) speakApprovalMessage(completionMessage);
    } catch {
      const message = "XiAV could not confirm the result. Refresh approval history before trying again. Do not repeat the approval yet.";
      setReply(message);
      setNotice(message);
      if (fromVoice) speakApprovalMessage(message);
    } finally {
      setDecidingApprovalId("");
    }
  };

  const runCommand = async (commandOverride?: string, fromVoice = false) => {
    const text = (commandOverride ?? command).trim();
    if (!text || running) return;
    setCommand(text);
    setRunning(true);
    setReply("");
    setStockMatches([]);
    await Speech.stop();
    setSpeaking(false);

    try {

      const voiceApproval = fromVoice
        ? resolveVoiceApprovalCommand(text, pendingActionRequests)
        : null;
      if (voiceApproval) {
        setCommand("");
        if (voiceApproval.kind === "decision") {
          await decidePreparedAction(voiceApproval.approvalId, voiceApproval.decision, true);
          return;
        }
        if (voiceApproval.kind === "confirm-required") {
          const confirmation = "This will create a payment link for " + voiceApproval.title +
            ". It will not charge the customer or send the link. To proceed, say: confirm payment link. To stop, say: reject.";
          setReply(confirmation);
          setNotice("Payment link needs a second, explicit voice confirmation.");
          speakApprovalMessage(confirmation);
          return;
        }
        const message = voiceApproval.kind === "ambiguous"
          ? "You have more than one action waiting. Please review the actions and choose one before approving."
          : "There is no matching pending action to approve or reject. Ask XiAV to prepare the action first.";
        setReply(message);
        setNotice(message);
        speakApprovalMessage(message);
        return;
      }

      setPendingActionRequests([]);
      setPendingApprovalCount(0);
      setApprovalHistoryAvailable(false);
      setPaymentUrl("");

      if (isProductCreationCommand(text)) {
        if (!canManage(workspace.role)) {
          setReply("Your workspace role cannot add products. Ask an owner, administrator or manager to add this item.");
        } else {
          const draft = parseProductDraft(text);
          if (!draft) {
            setReply("I could not separate those product details. Try: “Add 100 bunches of matooke at UGX 40,000” or “Add product maize flour, selling price 3,000, category food, opening stock 20, unit kg.”");
            return;
          }
          const priceSummary = draft.sellingPrice
            ? " Selling price: " + fmt(Number(draft.sellingPrice), workspace.default_currency) + "."
            : " Add the selling price in the form before saving.";
          const quantity = Number(draft.initialQuantity);
          const quantitySummary = quantity > 0 ? " Opening stock: " + quantity + " " + draft.unit + "." : "";
          const skuSummary = draft.generatedSku ? " I generated an editable SKU." : " I used the SKU you provided.";
          setNotice("Review the product details before saving.");
          setReply("I prepared a draft for " + draft.name + ". Unit: " + draft.unit + "." + quantitySummary + priceSummary + skuSummary + " Nothing is saved until you review the form and tap Save product.");
          onPrepareProduct(draft);
          if (fromVoice) Speech.speak(toSpokenText("I prepared " + draft.name + ". Review the details and confirm to save it."), { language: "en-UG", rate: 0.92 });
        }
        return;
      }

      if (/^(?:please\s+)?(?:receive|record)\s+stock\b/i.test(text)) {
        if (!canWrite(workspace.role)) {
          setReply("Your workspace role cannot record stock receipts. Ask an owner, administrator, manager or staff member with permission.");
          return;
        }
        const receipt = text.match(/^(?:please\s+)?(?:receive|record)\s+stock\s+(\d+(?:\.\d+)?)\s+(?:for|of)\s+(.+)$/i);
        if (!receipt) {
          setReply("I couldn't identify both the quantity and product. Try: “Receive stock 12 for Maize Flour.”");
          return;
        }
        const quantity = Number(receipt[1]);
        const query = receipt[2].trim().toLowerCase();
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
          setReply("Enter a positive quantity. Nothing has been changed.");
          return;
        }
        const matches = products.filter((product) =>
          product.name.toLowerCase().includes(query) || product.sku.toLowerCase() === query,
        );
        if (!matches.length) {
          setReply("I couldn't find an active product matching “" + receipt[2].trim() + "”. Add the product first or check its name.");
          return;
        }
        if (matches.length === 1) {
          const confirmation = "Please review " + quantity + " " + matches[0].unit + " of " + matches[0].name + ". XiAV will record it only after you confirm.";
          setReply(confirmation);
          onPrepareStock(matches[0], quantity);
          if (fromVoice) Speech.speak(toSpokenText(confirmation), { language: "en-UG", rate: 0.92 });
        } else {
          setStockQuantity(quantity);
          setStockMatches(matches);
          setReply("I found more than one matching product. Choose the correct item below. Nothing has been changed.");
        }
        return;
      }

      if (/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\b/i.test(text)) {
        if (!canWrite(workspace.role)) {
          setReply("Your workspace role cannot create customers. Ask an owner, administrator, manager or staff member with permission.");
          return;
        }
        const draft = parseCustomer(text);
        if (!draft) {
          setReply("Try: “Add customer Jane Doe, phone 07…, email jane@example.com.” You can review every field before saving.");
          return;
        }
        if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) {
          setReply("The email address does not look valid. Correct it in the customer form before saving.");
          return;
        }
        const confirmation = "I prepared a customer record for " + draft.name + ". Review the details and confirm before XiAV saves anything.";
        setReply(confirmation);
        onPrepareCustomer(draft);
        if (fromVoice) Speech.speak(toSpokenText(confirmation), { language: "en-UG", rate: 0.92 });
        return;
      }

      const needsBroaderReasoning = /\b(compare|trend|trending|forecast|predict|recommend|should|why|explain|analyse|analyze|across|versus|vs\.?|strategy|plan|this month|last month|past \d+|last \d+)\b/i.test(text);
      const asksForBroaderReasoning = needsBroaderReasoning ||
        /\b(how is my business doing|what should i focus on|which products should|help me decide)\b/i.test(text);
      const asksForAction = /\b(create|make|prepare|request|generate|cancel|confirm|fulfill|update|edit|publish|advertise|send|pay|collect|mark|get|reorder|restock|buy)\b/i.test(text) &&
        /\b(order|payment|checkout|invoice|customer|product|stock|ad|advert|purchase|supplier|listing|link)\b/i.test(text);

      const askAI = async () => {
        const baseUrl = apiBaseUrl?.trim().replace(/\/+$/, "") ?? "";
        if (!baseUrl) {
          setReply("The remote AI reasoning service is not configured for this build. This build will not send development requests to XiAV production. Your built-in stock, orders, customer and summary commands are still available.");
          return;
        }
        if (!accessToken) {
          setReply("Your sign-in session is missing. Sign in again before using the expanded AI reasoning service.");
          return;
        }

        try {
          const endpoint = new URL(baseUrl);
          if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:") {
            throw new Error("Unsupported XiAV API URL");
          }
          setNotice("XiAV is reasoning over your authorised business records…");
          const response = await fetch(endpoint.origin + "/api/agent", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + accessToken,
            },
            body: JSON.stringify({ message: text, workspaceId: workspace.id, voiceMode: true }),
          });
          const result = await response.json().catch(() => null) as
            | { ok?: boolean; message?: string; error?: string; toolsUsed?: string[]; pendingApprovals?: Array<{ id: string; title: string; actionType: string; explanation?: string }> }
            | null;

          if (!response.ok || !result?.ok) {
            setReply(result?.error || "XiAV could not answer just now. Please try again.");
            return;
          }

          const approvals = Array.isArray(result.pendingApprovals) ? result.pendingApprovals : [];
          setPendingActionRequests(approvals.map((item) => ({ id: item.id, title: item.title, actionType: item.actionType })));
          setPendingApprovalCount(approvals.length);
          const nextReply = result.message || "XiAV finished, but there is no written answer yet.";
          const spokenReply = approvals.length
            ? nextReply + " I have prepared " + approvals.length + " action" + (approvals.length === 1 ? "" : "s") + " for your approval. Tap Review and approve to continue. Nothing has been changed yet."
            : nextReply;
          setReply(spokenReply);
          void Speech.stop();
          const spoken = toSpokenText(spokenReply);
          if (spoken) {
            Speech.speak(spoken, { language: "en-UG", rate: 0.92 });
          }
          const used = Array.isArray(result.toolsUsed) ? result.toolsUsed.length : 0;
          setNotice(approvals.length
            ? "XiAV prepared " + approvals.length + " action(s). Nothing changed. Review them before approving."
            : used
              ? "XiAV checked " + used + " authorised business tool(s). No business records were changed."
              : "AI response ready. No business records were changed.");
        } catch {
          setReply("XiAV could not reach its AI reasoning service from this phone. Check the configured XiAV API address and try again.");
        }
      };

      if (asksForBroaderReasoning || asksForAction) {
        await askAI();
        return;
      }

      const wantsStock = /inventory|stock|product|reorder|low.?stock/.test(text);
      const wantsOrders = /order|sales|revenue/.test(text);
      const wantsCustomers = /customer|client/.test(text);

      if (wantsStock) {
        if (!products.length) {
          setReply("Your inventory is empty. Add products and record opening stock to start tracking quantities.");
          return;
        }
        const rows = products.map((product) => ({
          ...product,
          quantity: stock[product.id] ?? 0,
          low: (stock[product.id] ?? 0) <= Number(product.reorder_level ?? 0),
        }));
        const low = rows.filter((row) => row.low);
        const total = rows.reduce((sum, row) => sum + row.quantity, 0);
        const named = products.find((product) => text.toLowerCase().includes(product.name.toLowerCase()) || text.toLowerCase().includes(product.sku.toLowerCase()));
        if (named) {
          const item = rows.find((row) => row.id === named.id)!;
          setReply(named.name + " has " + item.quantity + " " + named.unit + " recorded. Its reorder level is " + named.reorder_level + ". " + (item.low ? "It is at or below its reorder level." : "It is above its reorder level."));
        } else {
          const details = (low.length ? low : rows).slice(0, 6).map((row) =>
            row.name + ": " + row.quantity + " " + row.unit + (row.low ? " (low stock)" : ""),
          ).join(". ");
          setReply("You have " + rows.length + " active products and " + total.toLocaleString("en-UG") + " units recorded. " + low.length + " product(s) are at or below their reorder level. " + details);
        }
        return;
      }

      if (wantsOrders) {
        if (!orders.length) {
          setReply("There are no orders in " + workspace.name + " yet.");
          return;
        }
        const total = orders.reduce((sum, order) => sum + Number(order.total_amount), 0);
        const recent = orders.slice(0, 5).map((order) =>
          order.order_number + ": " + order.status + ", " + fmt(Number(order.total_amount), order.currency),
        ).join(". ");
        setReply("I can see " + orders.length + " order record(s). The combined value of the orders currently loaded is " + fmt(total, workspace.default_currency) + ". Latest orders: " + recent);
        return;
      }

      if (wantsCustomers) {
        setReply("You have " + customers.length + " active customer record(s) in " + workspace.name + ".");
        return;
      }

      if (/today|business|summary|overview|brief|report|how.*business|how.*doing/.test(text)) {
        const low = products.filter((product) => (stock[product.id] ?? 0) <= Number(product.reorder_level ?? 0));
        const unpaid = orders.filter((order) => order.payment_status !== "paid").length;
        setReply("Your " + workspace.name + " snapshot: " + products.length + " active products, " + customers.length + " active customers, " + orders.length + " orders and " + low.length + " low-stock product(s). " + unpaid + " order(s) are not marked as paid.");
        return;
      }

      await askAI();
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (!pendingVoiceCommand) return;
    void runCommand(pendingVoiceCommand, true);
    setPendingVoiceCommand("");
  }, [pendingVoiceCommand]);

  const speakReply = async () => {
    if (!reply.trim()) return;
    if (speaking) {
      void Speech.stop();
      setSpeaking(false);
      return;
    }
    try {
      const spoken = toSpokenText(reply);
      if (!spoken) return;
      const options = speechPlaybackOptions();
      let voice: string | undefined;
      try {
        const voices = await Speech.getAvailableVoicesAsync();
        voice = pickNaturalVoice(voices.map((item) => ({
          name: item.name,
          lang: item.language,
        })))?.name;
        const match = voices.find((item) => item.name === voice);
        voice = match?.identifier;
      } catch {
        voice = undefined;
      }
      Speech.speak(spoken, {
        language: options.language,
        rate: options.rate,
        voice,
        onStart: () => setSpeaking(true),
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => {
          setSpeaking(false);
          setNotice("XiAV could not speak just now. You can still read the answer.");
        },
      });
    } catch {
      setNotice("Spoken replies are not available on this phone. You can still read the answer.");
    }
  };

  return (
    <Panel style={styles.panel}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.eyebrow}>ASK IN PLAIN WORDS</Text>
          <Text style={styles.title}>Talk to XiAV</Text>
          <Text style={styles.subtitle}>Speak naturally. XiAV checks your shop records.</Text>
        </View>
        <Badge tone="green">Ready</Badge>
      </View>

      <View style={styles.voiceRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? "Stop listening" : "Start voice input"}
          accessibilityState={{ selected: listening }}
          onPress={() => {
          setPendingVoiceCommand("");
          void startListening();
        }}
          style={({ pressed }) => [
            styles.micButton,
            listening && styles.micButtonActive,
            pressed && styles.micButtonPressed,
          ]}
        >
          <Text style={styles.micGlyph}>{listening ? "■" : "🎙️"}</Text>
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.voiceTitle}>{listening ? "I'm listening…" : "Press the microphone to speak"}</Text>
          <Text style={styles.voiceHint}>{listening ? "Keep speaking naturally. Tap the microphone again when you are finished." : "Tap once to start speaking, then tap again to finish. You can also type."}</Text>
        </View>
      </View>

      <TextInput
        value={command}
        onChangeText={setCommand}
        placeholder="e.g. How much did I keep today? Or check what is running low…"
        placeholderTextColor={palette.subtle}
        multiline
        maxLength={1000}
        editable={!running && !listening}
        style={styles.commandInput}
        selectionColor={palette.cyan}
        accessibilityLabel="Your request for XiAV"
      />

      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <ActionButton title="Ask XiAV" onPress={() => void runCommand()} loading={running} disabled={!command.trim() || listening} />
        </View>
        <ActionButton title="Clear" onPress={() => { setCommand(""); setReply(""); setStockMatches([]); setNotice("Ready for your next request."); }} variant="secondary" disabled={running || listening} />
      </View>

      <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>

      {stockMatches.length > 1 ? (
        <View style={styles.matches}>
          <Text style={styles.matchHeading}>Choose the correct product</Text>
          {stockMatches.map((product) => (
            <Pressable key={product.id} style={styles.matchRow} onPress={() => {
              onPrepareStock(product, stockQuantity);
              setStockMatches([]);
              setReply("Review and confirm the stock receipt in the next step. Nothing has been recorded yet.");
            }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.matchName}>{product.name}</Text>
                <Text style={styles.matchSub}>{product.sku} · {product.unit}</Text>
              </View>
              <Text style={styles.matchArrow}>›</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {reply ? (
        <View style={styles.replyBox}>
          <View style={styles.replyTop}>
            <Text style={styles.replyLabel}>XIAV RESPONSE</Text>
            <Pressable onPress={() => void speakReply()} accessibilityRole="button">
              <Text style={styles.speakText}>{speaking ? "Stop speaking" : "Hear the answer"}</Text>
            </Pressable>
          </View>
          <Text style={styles.replyText}>{reply}</Text>
        </View>
      ) : null}

      {pendingApprovalCount > 0 || approvalHistoryAvailable ? (
        <ActionButton
          title={pendingApprovalCount > 0
            ? "Review and approve " + pendingApprovalCount + " action(s)"
            : paymentUrl ? "Open payment link to share" : "View approval result"}
          onPress={onOpenApprovals}
          variant="secondary"
          disabled={Boolean(decidingApprovalId)}
        />
      ) : null}

      <Text style={styles.privacy}>The microphone turns on only after you tap it. XiAV does not save a voice recording. Changes still wait for your OK.</Text>
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 13, borderColor: "rgba(72,213,213,0.24)", backgroundColor: "#0B1D32" },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  eyebrow: { color: palette.cyan, fontSize: 8, fontWeight: "900", letterSpacing: 1 },
  title: { color: palette.text, fontSize: 21, fontWeight: "900", letterSpacing: -0.45 },
  subtitle: { color: palette.muted, fontSize: 11, lineHeight: 17 },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  micButton: { width: 62, height: 62, borderRadius: 31, backgroundColor: "rgba(72,213,213,0.13)", borderWidth: 1, borderColor: "rgba(72,213,213,0.45)", alignItems: "center", justifyContent: "center" },
  micButtonActive: { backgroundColor: "rgba(242,140,145,0.2)", borderColor: palette.red },
  micButtonPressed: { opacity: 0.76, transform: [{ scale: 0.97 }] },
  micGlyph: { color: palette.cyan, fontSize: 25, fontWeight: "900" },
  voiceTitle: { color: palette.text, fontSize: 13, fontWeight: "800" },
  voiceHint: { color: palette.muted, fontSize: 10, lineHeight: 15 },
  commandInput: { minHeight: 76, maxHeight: 140, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: "#07172A", color: palette.text, fontSize: 13, lineHeight: 19, paddingHorizontal: 13, paddingVertical: 11, textAlignVertical: "top" },
  actions: { flexDirection: "row", alignItems: "center", gap: 9 },
  notice: { color: palette.muted, fontSize: 10, lineHeight: 16 },
  matches: { gap: 7 },
  matchHeading: { color: palette.text, fontSize: 12, fontWeight: "800" },
  matchRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: palette.background, borderRadius: 11, borderWidth: 1, borderColor: palette.line, padding: 11 },
  matchName: { color: palette.text, fontSize: 12, fontWeight: "800" },
  matchSub: { color: palette.subtle, fontSize: 10 },
  matchArrow: { color: palette.cyan, fontSize: 22 },
  replyBox: { borderRadius: 12, padding: 12, backgroundColor: "rgba(57,137,245,0.08)", borderWidth: 1, borderColor: "rgba(57,137,245,0.2)", gap: 8 },
  replyTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  replyLabel: { color: palette.blueLight, fontSize: 8, fontWeight: "900", letterSpacing: 1 },
  speakText: { color: palette.cyan, fontSize: 10, fontWeight: "800" },
  replyText: { color: palette.text, fontSize: 12, lineHeight: 19 },
  privacy: { color: palette.subtle, fontSize: 9, lineHeight: 14 },
});
