"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createCustomerWithApproval,
  createProductWithApproval,
  recordReceivedStockWithApproval,
  runBusinessCommand,
} from "@/app/dashboard/agent-actions";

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
type ProductDraft = {
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: string;
  sellingPrice: string;
  reorderLevel: string;
  initialQuantity: string;
  generatedSku: boolean;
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

const spokenCounts: Record<string, number> = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, dozen: 12,
};
const oneToNinePattern = "(?:one|two|three|four|five|six|seven|eight|nine)";
const countPhrasePattern =
  "(?:\\d+(?:\\.\\d+)?|zero|one|a|an|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]" +
  oneToNinePattern +
  ")?|dozen)";

function parseSpokenNumber(value: string): number {
  const cleaned = value.replace(/,/g, "").replace(/\b(?:ugx|shillings?|shs)\b/gi, "").trim().toLowerCase();
  const numericValue = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (numericValue) return Number(numericValue[0]);

  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1 && words[0] in spokenCounts) return spokenCounts[words[0]];
  if (words.length === 2 && words.every((word) => word in spokenCounts)) {
    const [first, second] = words.map((word) => spokenCounts[word]);
    if (first >= 20 && first % 10 === 0 && second < 10) return first + second;
  }
  return Number.NaN;
}

function isProductCreationCommand(commandText: string): boolean {
  const command = commandText.trim();
  const explicit = /^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?product\b|^(?:(?:i\s+)?(?:want|need)\s+you\s+to\s+)(?:add|create)\s+(?:a\s+)?product\b/i;
  if (explicit.test(command)) return true;

  const countFirst = new RegExp(
    "^(?:please\\s+)?(?:add|create|register)\\s+" + countPhrasePattern + "\\s+(.+)$",
    "i",
  );
  const natural = command.match(countFirst);
  if (!natural) return false;
  const description = natural[1].trim();
  return !/^(?:customer|customers|client|clients|order|orders|supplier|suppliers|stock|money|expense|expenses)\b/i.test(description);
}

const productUnitPattern = "books?|boxes|bags?|bottles?|pieces?|packs?|cartons?|cases?|pairs?|units?|items?|phones?|shirts?|shoes?|tablets?|laptops?|computers?|chairs?|tables?|jars?|cans?|tins?|packets?|sachets?|rolls?|bundles?|kilograms?|kgs?|grams?|litres?|liters?|metres?|meters?";
const productUnitWords = new RegExp("^(?:" + productUnitPattern + ")$", "i");

function singularUnit(value: string): string {
  const units: Record<string, string> = {
    books: "book", boxes: "box", bags: "bag", bottles: "bottle", pieces: "piece",
    packs: "pack", cartons: "carton", cases: "case", pairs: "pair", units: "unit",
    items: "item", phones: "phone", shirts: "shirt", shoes: "shoe", tablets: "tablet",
    laptops: "laptop", computers: "computer", chairs: "chair", tables: "table",
    jars: "jar", cans: "can", tins: "tin", packets: "packet", sachets: "sachet",
    rolls: "roll", bundles: "bundle", kilograms: "kg", kgs: "kg", grams: "gram",
    litres: "litre", liters: "litre", metres: "metre", meters: "metre",
  };
  const key = value.toLowerCase();
  if (units[key]) return units[key];
  if (key.endsWith("ies")) return key.slice(0, -3) + "y";
  return key.endsWith("s") ? key.slice(0, -1) : key;
}

function parseProductDraft(commandText: string): ProductDraft | null {
  const command = commandText.trim().replace(/[.!?]+$/, "");
  const explicitPrefix = command.match(/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?product(?:\s+(?:called|named))?\s+|^(?:(?:i\s+)?(?:want|need)\s+you\s+to\s+)(?:add|create)\s+(?:a\s+)?product(?:\s+(?:called|named))?\s+/i);

  let details = "";
  let initialQuantity = 0;
  let inferredUnit = "";

  if (explicitPrefix) {
    details = command.slice(explicitPrefix[0].length).trim();
  } else {
    const naturalPrefix = command.match(
      new RegExp("^(?:please\\s+)?(?:add|create|register)\\s+(" + countPhrasePattern + ")\\s+(.+)$", "i"),
    );
    if (!naturalPrefix) return null;

    initialQuantity = parseSpokenNumber(naturalPrefix[1]);
    details = naturalPrefix[2].trim()
      .replace(/^(?:new|more)\s+/i, "")
      .replace(/\s+(?:to|into)\s+(?:my\s+)?(?:inventory|stock|shop|store)\.?$/i, "");

    const ofPattern = details.match(new RegExp("^(" + productUnitPattern + ")\\s+of\\s+(.+)$", "i"));
    if (ofPattern) {
      inferredUnit = singularUnit(ofPattern[1]);
      details = ofPattern[2].trim();
    } else {
      const singleNoun = productUnitWords.exec(details);
      if (singleNoun) {
        inferredUnit = singularUnit(singleNoun[1]);
        details = singleNoun[1].charAt(0).toUpperCase() + singleNoun[1].slice(1);
      } else {
        const trailingUnit = details.match(new RegExp("^(.+?)\\s+(" + productUnitPattern + ")$", "i"));
        if (trailingUnit) {
          inferredUnit = singularUnit(trailingUnit[2]);
          details = trailingUnit[1].trim();
        }
      }
    }
  }

  const labelPattern = /\b(sku|product\s+code|category|unit|cost\s+price|buying\s+price|purchase\s+price|selling\s+price|sale\s+price|price|reorder\s+level|low[ -]stock\s+(?:alert\s+)?level|opening\s+stock|initial\s+stock|initial\s+quantity|quantity)\b/gi;
  const labels = Array.from(details.matchAll(labelPattern));
  let name = (labels.length ? details.slice(0, labels[0].index) : details)
    .replace(/[,;\s]+$/, "")
    .replace(/\s+with$/i, "")
    .trim();
  if (!name || name.length > 160) return null;

  // Infer the count unit from the product name before optional spoken
  // metadata such as SKU, prices, category and reorder level.
  if (!inferredUnit) {
    const singleNameUnit = productUnitWords.exec(name);
    if (singleNameUnit) {
      inferredUnit = singularUnit(singleNameUnit[0]);
      name = name.charAt(0).toUpperCase() + name.slice(1);
    } else {
      const nameWithUnit = name.match(new RegExp("^(.+?)\\s+(" + productUnitPattern + ")$", "i"));
      if (nameWithUnit) {
        inferredUnit = singularUnit(nameWithUnit[2]);
        name = nameWithUnit[1].trim();
      }
    }
  }

  const values: Record<string, string> = {};
  labels.forEach((match, index) => {
    const label = match[0].toLowerCase().replace(/\s+/g, " ");
    const valueStart = (match.index ?? 0) + match[0].length;
    const valueEnd = index + 1 < labels.length ? (labels[index + 1].index ?? details.length) : details.length;
    const raw = details.slice(valueStart, valueEnd)
      .replace(/^[\s:=,;]+|[\s,;]+$/g, "")
      .replace(/^(?:is|of|at)\s+/i, "")
      .trim();
    values[label] = raw;
  });

  const spokenSku = values["sku"] || values["product code"] || "";
  const generatedSku = !spokenSku;
  const skuName = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "PRODUCT";
  const suffix = typeof globalThis.crypto !== "undefined" && "randomUUID" in globalThis.crypto
    ? globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()
    : Math.random().toString(36).slice(2, 10).toUpperCase();

  const costValue = values["cost price"] || values["buying price"] || values["purchase price"] || "";
  const sellingValue = values["selling price"] || values["sale price"] || values["price"] || "";
  const reorderValue = values["reorder level"] || values["low-stock level"] || values["low stock level"] || values["low-stock alert level"] || values["low stock alert level"] || "";
  const quantityValue = values["opening stock"] || values["initial stock"] || values["initial quantity"] || values["quantity"] || "";

  const costPrice = costValue ? parseSpokenNumber(costValue) : null;
  const sellingPrice = sellingValue ? parseSpokenNumber(sellingValue) : 0;
  const reorderLevel = reorderValue ? parseSpokenNumber(reorderValue) : 0;
  const parsedInitialQuantity = quantityValue ? parseSpokenNumber(quantityValue) : initialQuantity;
  const draft: ProductDraft = {
    name,
    sku: (spokenSku || "XIAV-" + skuName + "-" + suffix).slice(0, 80),
    category: values["category"] || "",
    unit: values["unit"] || inferredUnit || "unit",
    costPrice: costPrice === null ? "" : String(costPrice),
    sellingPrice: String(sellingPrice),
    reorderLevel: String(reorderLevel),
    initialQuantity: String(parsedInitialQuantity),
    generatedSku,
  };

  if (
    draft.category.length > 100 ||
    draft.unit.length > 24 ||
    (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
    !Number.isFinite(sellingPrice) || sellingPrice < 0 ||
    !Number.isFinite(reorderLevel) || reorderLevel < 0 ||
    !Number.isFinite(parsedInitialQuantity) || parsedInitialQuantity < 0 || parsedInitialQuantity > 1_000_000_000
  ) return null;

  return draft;
}

export function CommandCentre({ workspaces, products }: { workspaces: WorkspaceChoice[]; products: AgentProductChoice[] }) {
  const router = useRouter();
  const [command, setCommand] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [running, setRunning] = useState(false);
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft | null>(null);
  const [productDraft, setProductDraft] = useState<ProductDraft | null>(null);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0].id : "");
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [stockDraft, setStockDraft] = useState<StockDraft | null>(null);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [recordingStock, setRecordingStock] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceCommand, setVoiceCommand] = useState(false);

  async function confirmProductCreation() {
    if (!productDraft || !selectedWorkspaceId || creatingCustomer) return;
    setCreatingCustomer(true);
    setNotice("Saving the product you approved…");
    try {
      const result = await createProductWithApproval({
        organizationId: selectedWorkspaceId,
        sku: productDraft.sku,
        name: productDraft.name,
        category: productDraft.category,
        unit: productDraft.unit,
        costPrice: productDraft.costPrice === "" ? null : Number(productDraft.costPrice),
        sellingPrice: Number(productDraft.sellingPrice),
        reorderLevel: Number(productDraft.reorderLevel),
        initialQuantity: Number(productDraft.initialQuantity),
      });
      publishReply(result.message, voiceCommand);
      setNotice(result.ok
        ? (voiceCommand ? "Product created. Speaking the confirmation aloud." : "Product created successfully.")
        : "Product was not saved.");
      if (result.ok) {
        setProductDraft(null);
        setCommand("");
        setVoiceCommand(false);
        router.refresh();
      }
    } catch {
      const message = "Something went wrong. XiAV could not confirm that the product was saved.";
      publishReply(message, voiceCommand);
      setNotice(message);
    } finally {
      setCreatingCustomer(false);
    }
  }

  function cancelProductDraft() {
    setProductDraft(null);
    setCommand("");
    setVoiceCommand(false);
    setNotice("Product creation cancelled. Nothing was saved.");
  }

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
      publishReply(result.message, voiceCommand);
      setNotice(result.ok ? (voiceCommand ? "Customer record saved. Speaking the reply aloud." : "Customer record saved.") : "Customer was not saved.");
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
      publishReply(result.message, voiceCommand);
      setNotice(result.ok ? (voiceCommand ? "Stock receipt recorded. Speaking the reply aloud." : "Stock receipt recorded.") : "Stock receipt was not recorded.");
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

  function speakReplyText(text: string): boolean {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setNotice("Spoken replies are not supported in this browser. You can read the text reply instead.");
      return false;
    }

    const message = text.trim();
    if (!message) return false;

    const utterance = new SpeechSynthesisUtterance(message);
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
    return true;
  }

  function toggleReplySpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window && speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    speakReplyText(reply);
  }

  function publishReply(message: string, shouldSpeak: boolean) {
    setReply(message);
    if (shouldSpeak && speakReplyText(message)) {
      setNotice("Request completed. Speaking the reply aloud.");
    }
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

    let capturedTranscript = "";
    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const spokenText = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();

      if (spokenText) {
        capturedTranscript = spokenText;
        setCommand(spokenText);
        setVoiceCommand(true);
      }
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
    recognition.onend = () => {
      setListening(false);
      if (isProductCreationCommand(capturedTranscript)) {
        setNotice("I heard your product request. Preparing the product details for your approval…");
        void processCommand(capturedTranscript, true);
      }
    };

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
    await processCommand(command, voiceCommand);
  }

  async function processCommand(commandText: string, shouldSpeakReply: boolean) {
    if (!commandText.trim() || running) return;
    const normalizedCommand = commandText.trim();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    if (/^(?:please\s+)?(?:receive|record)\s+stock\b/i.test(normalizedCommand)) {
      setCustomerDraft(null);
      setStockDraft(null);
      const proposedStock = parseStockDraft(commandText);
      if (!proposedStock) {
        const message = "Try: receive stock 12 for Maize Flour.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
        return;
      }
      const query = proposedStock.productQuery.toLowerCase();
      const matches = products.filter((product) =>
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase() === query
      );
      if (matches.length === 0) {
        const message = "I couldn't find an active product matching that name. Add the product first or check its name.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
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
      const message = "I found the product. Please review the quantity. I will record the stock only after you confirm.";
      publishReply(message, shouldSpeakReply);
      setNotice(shouldSpeakReply ? "Please review the stock details. Speaking the reply aloud." : "Review the product and quantity. XiAV will record stock only after you confirm.");
      return;
    }

    const proposedCustomer = parseCustomerDraft(commandText);
    if (/^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?customer\b/i.test(normalizedCommand)) {
      setStockDraft(null);
      if (!proposedCustomer) {
        const message = "Try: add customer Jane Doe, phone 07..., email jane@example.com.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
        return;
      }
      if (workspaces.length === 0) {
        const message = "Create a business workspace before adding customers.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
        return;
      }
      setCustomerDraft(proposedCustomer);
      setSelectedWorkspaceId(workspaces.length === 1 ? workspaces[0].id : "");
      const message = "I have prepared the customer details. Please review them and approve before I save anything.";
      publishReply(message, shouldSpeakReply);
      setNotice(shouldSpeakReply ? "Please review the customer details. Speaking the reply aloud." : "Review the customer details and approve before XiAV saves anything.");
      return;
    }

    if (isProductCreationCommand(normalizedCommand)) {
      setCustomerDraft(null);
      setStockDraft(null);
      const draft = parseProductDraft(commandText);
      if (!draft) {
        const message = "I couldn't confidently identify the product details. Please say: add product maize flour, SKU MF-001, unit kg, selling price 4500, reorder level 12.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
        return;
      }
      if (workspaces.length === 0) {
        const message = "Create a business workspace before adding products.";
        publishReply(message, shouldSpeakReply);
        setNotice(message);
        return;
      }
      setProductDraft(draft);
      setSelectedWorkspaceId(workspaces.length === 1 ? workspaces[0].id : "");
      const skuText = draft.generatedSku ? `I generated SKU ${draft.sku}.` : `SKU ${draft.sku}.`;
      const priceText = draft.sellingPrice === "0"
        ? "No selling price was provided, so I have set it to zero."
        : `Selling price ${draft.sellingPrice} Ugandan shillings.`;
      const stockText = Number(draft.initialQuantity) > 0
        ? `Opening stock: ${draft.initialQuantity} ${draft.unit}.`
        : "No opening stock was provided.";
      const message = `I prepared ${draft.name}. ${skuText} Unit: ${draft.unit}. ${stockText} ${priceText} Please review the details and confirm before I save it.`;
      publishReply(message, shouldSpeakReply);
      setNotice(shouldSpeakReply ? "Product details prepared. Please review and confirm below." : "Review the product details and confirm before saving.");
      return;
    }

    setRunning(true);
    setCustomerDraft(null);
    setProductDraft(null);
    setStockDraft(null);
    setReply("");
    setNotice("XiAV is checking your business workspace…");
    try {
      const result = await runBusinessCommand(commandText);
      publishReply(result.message, shouldSpeakReply);
      setNotice(result.ok
        ? (shouldSpeakReply ? "Request completed. Speaking the reply aloud." : "Request completed.")
        : "I couldn't complete that request.");
    } catch {
      const failureMessage = "Something went wrong while processing that request. Please try again.";
      publishReply(failureMessage, shouldSpeakReply);
      setNotice(failureMessage);
    } finally {
      setVoiceCommand(false);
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
        <span className="agent-count">5 specialist roles</span>
      </div>

      <div className="agent-grid">
        {agents.map((agent) => (
          <article className="agent-card" key={agent.name}>
            <div className="agent-card-top">
              <span className="agent-symbol" aria-hidden="true">
                {agent.symbol}
              </span>
              <span className="agent-status">{agent.name === "Operations agent" ? "Read-only active" : agent.name === "Inventory agent" || agent.name === "Customer care agent" ? "Approval actions" : "In development"}</span>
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
            Add products by voice, check inventory, customers and orders. XiAV reads back product details and waits for your approval before saving.
          </p>
        </div>
      </div>

      <section className="voice-panel" aria-labelledby="voice-panel-title">
        <div className="voice-panel-copy">
          <p className="eyebrow">VOICE-FIRST CONTROL</p>
          <h2 id="voice-panel-title">Talk to XiAV</h2>
          <p className="muted">
            Speak naturally to add products or check your business records. XiAV prepares product details and asks you to approve before saving.
          </p>
        </div>

        <form className="voice-command-form" onSubmit={reviewCommand}>
          <label className="sr-only" htmlFor="xiav-command">
            Your request for XiAV
          </label>
          <input
            id="xiav-command"
            value={command}
            onChange={(event) => {
              setCommand(event.target.value);
              setVoiceCommand(false);
            }}
            placeholder="e.g. Add product maize flour, SKU MF-001, unit kg, selling price 4500…"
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
          <button className="button button-primary command-review-button" type="submit" disabled={!command.trim() || running || Boolean(productDraft)}>
            {running ? "Working…" : productDraft ? "Review product below" : "Run request"}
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
              I prepared this product from your spoken request. Nothing is saved until you confirm.
            </p>
            {workspaces.length > 1 && (
              <label className="customer-approval-field">
                <span>Business workspace</span>
                <select value={selectedWorkspaceId} onChange={(event) => setSelectedWorkspaceId(event.target.value)}>
                  <option value="">Choose a workspace</option>
                  {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                </select>
              </label>
            )}
            <div className="stock-product-match"><span>Product name</span><strong>{productDraft.name}</strong></div>
            <div className="stock-product-match"><span>SKU / product code</span><strong>{productDraft.sku}{productDraft.generatedSku ? " · generated by XiAV" : ""}</strong></div>
            <div className="stock-product-match"><span>Category · unit</span><strong>{productDraft.category || "Uncategorised"} · {productDraft.unit}</strong></div>
            <div className="stock-product-match"><span>Cost price</span><strong>{productDraft.costPrice === "" ? "Not provided" : `UGX ${Number(productDraft.costPrice).toLocaleString("en-UG")}`}</strong></div>
            <div className="stock-product-match"><span>Selling price</span><strong>UGX {Number(productDraft.sellingPrice).toLocaleString("en-UG")}</strong></div>
            <div className="stock-product-match"><span>Opening stock</span><strong>{Number(productDraft.initialQuantity).toLocaleString("en-UG")} {productDraft.unit}</strong></div>
            <div className="stock-product-match"><span>Low-stock alert level</span><strong>{productDraft.reorderLevel} {productDraft.unit}</strong></div>
            {Number(productDraft.initialQuantity) > 0 && (
              <p className="module-helper">XiAV will save the product and its opening stock together. The opening stock is not saved until you confirm.</p>
            )}
            {productDraft.sellingPrice === "0" && (
              <p className="module-helper">No selling price was recognised. Confirm only if UGX 0 is intentional; otherwise cancel and say the selling price aloud.</p>
            )}
            <div className="customer-approval-actions">
              <button type="button" className="button button-secondary" onClick={cancelProductDraft} disabled={creatingCustomer}>Cancel</button>
              <button type="button" className="button button-primary" onClick={confirmProductCreation} disabled={creatingCustomer || !selectedWorkspaceId}>
                {creatingCustomer ? "Saving…" : "Confirm & create product"}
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
          </div>
        )}
        <p className="voice-permission-hint">
          Your browser may ask for microphone permission the first time.
        </p>
      </section>
    </section>
  );
}
