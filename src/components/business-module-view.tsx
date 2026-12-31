"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createCustomerWithApproval,
  createOrderWithApproval,
  createProductWithApproval,
  recordReceivedStockWithApproval,
  updateProductPhotoWithApproval,
} from "@/app/dashboard/agent-actions";
import {
  cancelOrderRecord,
  confirmOrderRecord,
  fulfillOrderRecord,
  recordOrderCashMovement,
  updateCustomerRecord,
  updateProductRecord,
} from "@/app/dashboard/record-actions";
import { ProductPhoto } from "@/components/product-photo";
import { followUpDraft, summarizeCustomerActivity } from "@/lib/crm/customer-activity";
import { createClient as createBrowserSupabaseClient } from "@/lib/supabase/client";
import { formatMoney, resolveCurrency } from "@/lib/money/currency";
import { useI18n } from "@/components/i18n-provider";

type Workspace = { id: string; name: string; slug: string; default_currency: string; role: string };

function workspaceLabel(workspace: Workspace): string {
  return workspace.name;
}
type Customer = {
  id: string; organization_id: string; name: string; business_name: string | null;
  phone: string | null; email: string | null; notes: string | null; is_active: boolean; created_at: string;
};
type Product = {
  id: string; organization_id: string; name: string; sku: string; category: string | null;
  unit: string; cost_price: number | null; selling_price: number; reorder_level: number;
  quantity: number; is_active: boolean; workspace_name: string; currency: string;
  image_path: string | null;
};

const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function hashPhoto(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function photoExtension(file: File): string {
  return file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1] ?? "jpg";
}

function validatePhoto(file: File): string | null {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024) {
    return "Use a JPG, PNG or WebP photo smaller than 5 MB.";
  }
  return null;
}
type Order = {
  id: string; organization_id: string; order_number: string; status: string;
  payment_status: string; total_amount: number; currency: string; created_at: string;
  customer_id: string | null;
  customer_name: string;
  paid_amount?: number;
  refunded_amount?: number;
  outstanding_amount?: number;
  refundable_amount?: number;
  payment_ledger_available?: boolean;
  lines: Array<{ product_name_snapshot: string; quantity: number; unit_price: number }>;
};

const currencyFormat = (value: number, currency: string) => formatMoney(value, currency);

export function BusinessModuleView({
  section, workspaces, customers, products, orders, stockLoadFailed = false,
}: {
  section: "customers" | "inventory" | "orders";
  workspaces: Workspace[];
  customers: Customer[];
  products: Product[];
  orders: Order[];
  stockLoadFailed?: boolean;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [receiptFormOpen, setReceiptFormOpen] = useState(false);
  const [productPhoto, setProductPhoto] = useState<File | null>(null);
  const [productPhotoPreview, setProductPhotoPreview] = useState<string | null>(null);
  const [photoEditProductId, setPhotoEditProductId] = useState("");
  const [replacementPhoto, setReplacementPhoto] = useState<File | null>(null);
  const [replacementPhotoPreview, setReplacementPhotoPreview] = useState<string | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const editCameraInputRef = useRef<HTMLInputElement>(null);
  const editGalleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!productPhoto) {
      setProductPhotoPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(productPhoto);
    setProductPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [productPhoto]);

  useEffect(() => {
    if (!replacementPhoto) {
      setReplacementPhotoPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(replacementPhoto);
    setReplacementPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [replacementPhoto]);
  const [workspaceId, setWorkspaceId] = useState(workspaces.length === 1 && ["owner", "admin", "manager"].includes(workspaces[0]?.role ?? "") ? workspaces[0].id : "");
  const [customerName, setCustomerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [sku, setSku] = useState("");
  const [productName, setProductName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("unit");
  const [costPrice, setCostPrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [reorderLevel, setReorderLevel] = useState("0");
  const [openingStock, setOpeningStock] = useState("0");
  const [editingCustomerId, setEditingCustomerId] = useState("");
  const [editingProductId, setEditingProductId] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [followUpText, setFollowUpText] = useState("");
  const [productId, setProductId] = useState("");
  const [receiptQuantity, setReceiptQuantity] = useState("1");
  const [receiptNote, setReceiptNote] = useState("");
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const [orderWorkspaceId, setOrderWorkspaceId] = useState(workspaces.length === 1 ? workspaces[0]?.id ?? "" : "");
  const [orderCustomerId, setOrderCustomerId] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [orderLines, setOrderLines] = useState<Array<{ productId: string; quantity: string }>>([{ productId: "", quantity: "1" }]);
  const [orderRequestKey, setOrderRequestKey] = useState("");
  const [paymentOrderId, setPaymentOrderId] = useState("");
  const [paymentMovement, setPaymentMovement] = useState<"payment" | "refund">("payment");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "mobile_money" | "bank_transfer" | "card" | "other">("cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentRequestKey, setPaymentRequestKey] = useState("");

  const filteredCustomers = useMemo(() => customers.filter((item) =>
    [item.name, item.business_name, item.phone, item.email].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [customers, query]);
  const filteredProducts = useMemo(() => products.filter((item) =>
    [item.name, item.sku, item.category].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [products, query]);
  const productWorkspaceAllowed = ["owner", "admin", "manager"].includes(workspaces.find((w) => w.id === workspaceId)?.role ?? "");
  const filteredOrders = useMemo(() => orders.filter((item) =>
    [item.order_number, item.status, item.payment_status, item.customer_name].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [orders, query]);

  async function submitCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || !customerName.trim() || saving) return;
    setSaving(true);
    setNotice("Saving customer record…");
    try {
      const result = await createCustomerWithApproval({ organizationId: workspaceId, name: customerName, businessName, phone, email });
      setNotice(result.message);
      if (result.ok) {
        setCustomerName(""); setBusinessName(""); setPhone(""); setEmail("");
        setCustomerFormOpen(false); router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the customer was saved. Please try again.");
    } finally { setSaving(false); }
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || !productName.trim() || !sku.trim() || saving) return;
    if (productPhoto) {
      const photoError = validatePhoto(productPhoto);
      if (photoError) {
        setNotice(photoError);
        return;
      }
    }
    setSaving(true);
    setNotice(productPhoto ? "Saving product photo and details…" : "Saving product…");
    let uploadedImagePath: string | null = null;
    try {
      const result = await createProductWithApproval({
        organizationId: workspaceId, sku, name: productName, category, unit,
        costPrice: costPrice.trim() ? Number(costPrice) : null,
        sellingPrice: Number(sellingPrice), reorderLevel: Number(reorderLevel),
        initialQuantity: Number(openingStock),
      });
      if (!result.ok) {
        setNotice(result.message);
        return;
      }

      if (productPhoto && result.productId) {
        const imageHash = await hashPhoto(productPhoto);
        const imagePath = `${workspaceId}/${crypto.randomUUID()}.${photoExtension(productPhoto)}`;
        const supabase = createBrowserSupabaseClient();
        const { error: uploadError } = await supabase.storage.from("product-images").upload(
          imagePath,
          productPhoto,
          { contentType: productPhoto.type, upsert: false },
        );
        if (uploadError) throw uploadError;
        uploadedImagePath = imagePath;
        const photoResult = await updateProductPhotoWithApproval({
          productId: result.productId,
          imagePath,
          imageHash,
        });
        if (!photoResult.ok) {
          await supabase.storage.from("product-images").remove([imagePath]);
          uploadedImagePath = null;
          setNotice(`${result.message} The photo was not attached: ${photoResult.message}`);
          setSku(""); setProductName(""); setCategory(""); setUnit("unit");
          setCostPrice(""); setSellingPrice("0"); setReorderLevel("0"); setOpeningStock("0"); setProductPhoto(null);
          setProductFormOpen(false); router.refresh();
          return;
        }
        uploadedImagePath = null;
      } else if (productPhoto && !result.productId) {
        setNotice(`${result.message} Add the photo from My stock because the new product id was not returned.`);
        setProductFormOpen(false); router.refresh();
        return;
      }

      setNotice(result.message);
      setSku(""); setProductName(""); setCategory(""); setUnit("unit");
      setCostPrice(""); setSellingPrice("0"); setReorderLevel("0"); setOpeningStock("0"); setProductPhoto(null);
      setProductFormOpen(false); router.refresh();
    } catch (error) {
      if (uploadedImagePath) {
        try {
          await createBrowserSupabaseClient().storage.from("product-images").remove([uploadedImagePath]);
        } catch {
          // Preserve the original save error if storage cleanup also fails.
        }
      }
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      setNotice(message.includes("row-level security") || message.includes("permission")
        ? "XiAV could not upload the photo with this account. The product may already be saved; add the photo from My stock."
        : "XiAV could not confirm the product was saved. Please try again.");
    } finally { setSaving(false); }
  }

  async function submitReplacementPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = products.find((item) => item.id === photoEditProductId);
    if (!target || !replacementPhoto || photoSaving) return;
    const photoError = validatePhoto(replacementPhoto);
    if (photoError) {
      setNotice(photoError);
      return;
    }

    setPhotoSaving(true);
    setNotice("Uploading the original product photo…");
    let imagePath: string | null = null;
    const supabase = createBrowserSupabaseClient();
    try {
      const imageHash = await hashPhoto(replacementPhoto);
      imagePath = `${target.organization_id}/${crypto.randomUUID()}.${photoExtension(replacementPhoto)}`;
      const { error: uploadError } = await supabase.storage.from("product-images").upload(
        imagePath,
        replacementPhoto,
        { contentType: replacementPhoto.type, upsert: false },
      );
      if (uploadError) throw uploadError;

      const result = await updateProductPhotoWithApproval({ productId: target.id, imagePath, imageHash });
      setNotice(result.message);
      if (!result.ok) {
        await supabase.storage.from("product-images").remove([imagePath]);
        imagePath = null;
        return;
      }
      setPhotoEditProductId("");
      setReplacementPhoto(null);
      if (editCameraInputRef.current) editCameraInputRef.current.value = "";
      if (editGalleryInputRef.current) editGalleryInputRef.current.value = "";
      router.refresh();
    } catch (error) {
      if (imagePath) {
        try {
          await supabase.storage.from("product-images").remove([imagePath]);
        } catch {
          // Preserve the original update error if cleanup also fails.
        }
      }
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      setNotice(message.includes("row-level security") || message.includes("permission")
        ? "XiAV could not upload the photo with this account's permissions."
        : "The product photo could not be saved. Check the file and try again.");
    } finally {
      setPhotoSaving(false);
    }
  }

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || !(Number(receiptQuantity) > 0) || saving) return;
    setSaving(true);
    setNotice("Recording stock receipt…");
    try {
      const result = await recordReceivedStockWithApproval({
        productId, quantity: Number(receiptQuantity), note: receiptNote,
      });
      setNotice(result.message);
      if (result.ok) {
        setReceiptQuantity("1"); setReceiptNote(""); setReceiptFormOpen(false); router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the stock receipt was saved.");
    } finally { setSaving(false); }
  }

  const orderWorkspaceProducts = products.filter((product) => product.organization_id === orderWorkspaceId && product.is_active);
  const orderWorkspaceCustomers = customers.filter((customer) => customer.organization_id === orderWorkspaceId && customer.is_active);
  const estimatedOrderTotal = orderLines.reduce((total, line) => {
    const product = orderWorkspaceProducts.find((item) => item.id === line.productId);
    const quantity = Number(line.quantity);
    return total + (product && Number.isFinite(quantity) && quantity > 0 ? Number(product.selling_price) * quantity : 0);
  }, 0);

  function updateOrderLine(index: number, patch: Partial<{ productId: string; quantity: string }>) {
    setOrderLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }

  async function saveCustomerEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCustomerId || saving) return;
    setSaving(true);
    setNotice("Saving customer changes…");
    try {
      const result = await updateCustomerRecord({
        customerId: editingCustomerId,
        name: customerName,
        businessName,
        phone,
        email,
        notes: customerNotes,
      });
      setNotice(result.message);
      if (result.ok) {
        setEditingCustomerId("");
        setCustomerName(""); setBusinessName(""); setPhone(""); setEmail(""); setCustomerNotes("");
        router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the customer changes.");
    } finally { setSaving(false); }
  }

  async function saveProductEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingProductId || saving) return;
    setSaving(true);
    setNotice("Saving product changes…");
    try {
      const result = await updateProductRecord({
        productId: editingProductId,
        name: productName,
        sku,
        category,
        unit,
        costPrice: costPrice.trim() ? Number(costPrice) : null,
        sellingPrice: Number(sellingPrice),
        reorderLevel: Number(reorderLevel),
      });
      setNotice(result.message);
      if (result.ok) {
        setEditingProductId("");
        router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the product changes.");
    } finally { setSaving(false); }
  }

  async function runOrderAction(orderId: string, action: "confirm" | "fulfill" | "cancel") {
    if (saving) return;
    setSaving(true);
    setNotice(action === "confirm" ? "Confirming the order and updating stock…" : "Updating the order…");
    try {
      const result = action === "confirm"
        ? await confirmOrderRecord(orderId)
        : action === "fulfill"
          ? await fulfillOrderRecord(orderId)
          : await cancelOrderRecord(orderId);
      setNotice(result.message);
      if (result.ok) router.refresh();
    } catch {
      setNotice("XiAV could not confirm the order update. Stock was not assumed to have changed.");
    } finally { setSaving(false); }
  }

  async function submitOrderMoneyMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const order = orders.find((item) => item.id === paymentOrderId);
    const amount = Number(paymentAmount);
    if (!order || saving) return;
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
      setNotice("Enter a positive amount with no more than two decimal places.");
      return;
    }
    if (["mobile_money", "bank_transfer"].includes(paymentMethod) && !paymentReference.trim()) {
      setNotice("Enter the transaction reference for mobile money or a bank transfer.");
      return;
    }
    const movementLabel = paymentMovement === "payment" ? "payment received" : "refund paid";
    const confirmed = window.confirm(
      "Confirm that " + currencyFormat(amount, order.currency) + " was actually " + movementLabel +
      " for " + order.order_number + ". XiAV will save this as a cash-book movement. It does not move money or independently verify an offline transfer."
    );
    if (!confirmed) return;

    const requestKey = paymentRequestKey || globalThis.crypto.randomUUID();
    if (!paymentRequestKey) setPaymentRequestKey(requestKey);
    setSaving(true);
    setNotice(paymentMovement === "payment" ? "Recording the payment received…" : "Recording the refund paid…");
    try {
      const result = await recordOrderCashMovement({
        orderId: order.id,
        movement: paymentMovement,
        amount,
        paymentMethod,
        paymentReference,
        requestKey,
      });
      setNotice(result.message);
      if (result.ok) {
        setPaymentOrderId("");
        setPaymentAmount("");
        setPaymentReference("");
        setPaymentRequestKey("");
        router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the payment movement. The same request can be retried safely.");
    } finally {
      setSaving(false);
    }
  }

  function openOrderMoneyMovement(order: Order, movement: "payment" | "refund") {
    const amount = movement === "payment"
      ? Number(order.outstanding_amount ?? Math.max(Number(order.total_amount) - Number(order.paid_amount ?? 0), 0))
      : Number(order.refundable_amount ?? 0);
    setPaymentOrderId(order.id);
    setPaymentMovement(movement);
    setPaymentAmount(amount > 0 ? String(amount) : "");
    setPaymentMethod("cash");
    setPaymentReference("");
    setPaymentRequestKey(globalThis.crypto.randomUUID());
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderWorkspaceId || saving) return;
    const validLines = orderLines.map((line) => ({
      productId: line.productId,
      quantity: Number(line.quantity),
    }));
    if (validLines.length < 1 || validLines.some((line) =>
      !line.productId || !Number.isFinite(line.quantity) || line.quantity <= 0
    )) {
      setNotice("Choose a product and enter a positive quantity for every order line.");
      return;
    }

    const requestKey = orderRequestKey || globalThis.crypto.randomUUID();
    if (!orderRequestKey) setOrderRequestKey(requestKey);
    setSaving(true);
    setNotice("Creating your draft order…");
    try {
      const result = await createOrderWithApproval({
        organizationId: orderWorkspaceId,
        requestKey,
        customerId: orderCustomerId || null,
        notes: orderNotes,
        lines: validLines,
      });
      setNotice(result.message);
      if (result.ok) {
        setOrderCustomerId("");
        setOrderNotes("");
        setOrderLines([{ productId: "", quantity: "1" }]);
        setOrderFormOpen(false);
        setOrderRequestKey("");
        router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the sale. Try again; the same sale will not be saved twice.");
    } finally {
      setSaving(false);
    }
  }

  const title = section === "customers" ? t("nav.customers") : section === "inventory" ? t("nav.stock") : t("nav.orders");
  const description = section === "customers"
    ? t("module.customersHelp")
    : section === "inventory"
      ? t("module.stockHelp")
      : t("module.ordersHelp");

  return (
    <section className="module-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">{t("module.operations")}</p>
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        {section === "customers" && (
          <button className="button button-primary" type="button" onClick={() => setCustomerFormOpen((open) => !open)}>{t("module.addCustomer")}</button>
        )}
        {section === "inventory" && (
          <div className="module-action-pair">
            <button className="button button-secondary" type="button" onClick={() => setReceiptFormOpen((open) => !open)}>{t("module.stockArrived")}</button>
            <button className="button button-primary" type="button" onClick={() => setProductFormOpen((open) => !open)}>{t("module.addProduct")}</button>
          </div>
        )}
        {section === "orders" && (
          <button className="button button-primary" type="button" onClick={() => setOrderFormOpen((open) => !open)}>{t("module.newSale")}</button>
        )}
      </div>

      <div className="module-stats">
        {section === "customers" ? (
          <>
            <article className="module-stat"><span>{t("nav.customers")}</span><strong>{customers.filter((x) => x.is_active).length}</strong></article>
            <article className="module-stat"><span>{t("module.businesses")}</span><strong>{workspaces.length}</strong></article>
            <article className="module-stat"><span>{t("module.haveContact")}</span><strong>{customers.filter((x) => x.phone || x.email).length}</strong></article>
          </>
        ) : section === "inventory" ? (
          <>
            <article className="module-stat"><span>{t("module.products")}</span><strong>{products.length}</strong></article>
            <article className="module-stat"><span>{t("module.runningLow")}</span><strong>{stockLoadFailed ? "—" : products.filter((x) => x.quantity <= x.reorder_level).length}</strong></article>
            <article className="module-stat"><span>{t("module.itemsCounted")}</span><strong>{stockLoadFailed ? "—" : products.reduce((total, item) => total + item.quantity, 0).toLocaleString("en-UG")}</strong></article>
          </>
        ) : (
          <>
            <article className="module-stat"><span>{t("nav.orders")}</span><strong>{orders.length}</strong></article>
            <article className="module-stat"><span>{t("module.notYetPaid")}</span><strong>{orders.filter((x) => !["paid", "refunded"].includes(x.payment_status.toLowerCase())).length}</strong></article>
            <article className="module-stat"><span>{t("module.paid")}</span><strong>{orders.filter((x) => x.payment_status.toLowerCase() === "paid").length}</strong></article>
          </>
        )}
      </div>

      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {section === "inventory" && stockLoadFailed && (
        <p className="inline-notice" role="status">{t("module.stockCountFailed")}</p>
      )}
      {orderFormOpen && section === "orders" && (
        <form className="module-form-card" onSubmit={submitOrder}>
          <div>
            <p className="eyebrow">{t("module.newSaleEyebrow")}</p>
            <h2>{t("module.writeSale")}</h2>
            <p className="module-helper">{t("module.saleHelp")}</p>
          </div>
          <label className="field">
            <span>{t("cash.myBusiness")}</span>
            <select
              value={orderWorkspaceId}
              onChange={(event) => { setOrderWorkspaceId(event.target.value); setOrderCustomerId(""); setOrderLines([{ productId: "", quantity: "1" }]); }}
              required
            >
              <option value="" disabled>{t("cash.chooseBusiness")}</option>
              {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspaceLabel(workspace)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t("module.customerOptional")}</span>
            <select value={orderCustomerId} onChange={(event) => setOrderCustomerId(event.target.value)}>
              <option value="">{t("module.walkIn")}</option>
              {orderWorkspaceCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.business_name ? ` — ${customer.business_name}` : ""}</option>)}
            </select>
          </label>
          <div className="order-lines-heading">
            <strong>{t("module.products")}</strong>
            <button className="button button-secondary order-add-line" type="button" onClick={() => setOrderLines((current) => current.length < 50 ? [...current, { productId: "", quantity: "1" }] : current)} disabled={orderLines.length >= 50}>{t("module.addLine")}</button>
          </div>
          {orderLines.map((line, index) => {
            const selected = orderWorkspaceProducts.find((product) => product.id === line.productId);
            return (
              <div className="order-line-editor" key={index}>
                <label className="field">
                  <span>{t("module.productN", { n: index + 1 })}</span>
                  <select value={line.productId} onChange={(event) => updateOrderLine(index, { productId: event.target.value })} required>
                    <option value="">{t("module.chooseProduct")}</option>
                    {orderWorkspaceProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku} · {currencyFormat(Number(product.selling_price), product.currency)} / {product.unit}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>{t("module.quantity", { unit: selected?.unit ?? t("module.units") })}</span>
                  <input type="number" min="0.001" max="1000000000" step="0.001" value={line.quantity} onChange={(event) => updateOrderLine(index, { quantity: event.target.value })} required />
                </label>
                <div className="order-line-total">
                  <span>{t("module.lineEstimate")}</span>
                  <strong>{selected ? currencyFormat(Number(selected.selling_price) * Number(line.quantity || 0), selected.currency) : "—"}</strong>
                </div>
                <button className="order-remove-line" type="button" onClick={() => setOrderLines((current) => current.filter((_, lineIndex) => lineIndex !== index))} disabled={orderLines.length <= 1} aria-label={t("module.removeLine", { n: index + 1 })}>{t("common.remove")}</button>
              </div>
            );
          })}
          {orderWorkspaceProducts.length === 0 && <p className="module-helper">{t("module.noProductsSale")}</p>}
          <div className="order-total-estimate">
            <span>{t("module.estimatedTotal")}</span>
            <strong>{currencyFormat(estimatedOrderTotal, resolveCurrency(workspaces.find((workspace) => workspace.id === orderWorkspaceId)?.default_currency))}</strong>
            <small>{t("module.checksPrices")}</small>
          </div>
          <label className="field">
            <span>{t("module.orderNotes")}</span>
            <textarea value={orderNotes} onChange={(event) => setOrderNotes(event.target.value)} maxLength={4000} rows={3} />
          </label>
          <div className="module-form-actions">
            <button className="button button-secondary" type="button" onClick={() => setOrderFormOpen(false)} disabled={saving}>{t("common.cancel")}</button>
            <button className="button button-primary" type="submit" disabled={saving || orderWorkspaceProducts.length === 0 || orderLines.some((line) => !line.productId || !(Number(line.quantity) > 0))}>{saving ? t("common.saving") : t("module.saveSale")}</button>
          </div>
        </form>
      )}



      {editingCustomerId && section === "customers" && (
        <form className="module-form-card" onSubmit={saveCustomerEdits}>
          <div><p className="eyebrow">CUSTOMER RECORD</p><h2>Edit customer</h2></div>
          <label className="field"><span>{t("module.customerName")}</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={160} required /></label>
          <label className="field"><span>{t("module.businessOptional")}</span><input value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={160} /></label>
          <label className="field"><span>{t("module.phoneOptional")}</span><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} inputMode="tel" /></label>
          <label className="field"><span>{t("module.emailOptional")}</span><input value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} type="email" /></label>
          <label className="field"><span>Notes (optional)</span><textarea value={customerNotes} onChange={(e) => setCustomerNotes(e.target.value)} maxLength={4000} rows={3} /></label>
          {followUpText && <label className="field"><span>Follow-up draft · not sent</span><textarea value={followUpText} readOnly rows={3} /></label>}
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => { setEditingCustomerId(""); setFollowUpText(""); }} disabled={saving}>{t("common.cancel")}</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save customer"}</button></div>
        </form>
      )}

      {editingProductId && section === "inventory" && (
        <form className="module-form-card" onSubmit={saveProductEdits}>
          <div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>Edit product</h2></div>
          <div className="module-form-grid">
            <label className="field"><span>{t("module.productName")}</span><input value={productName} onChange={(e) => setProductName(e.target.value)} maxLength={180} required /></label>
            <label className="field"><span>{t("module.productCode")}</span><input value={sku} onChange={(e) => setSku(e.target.value)} maxLength={80} required /></label>
            <label className="field"><span>Category (optional)</span><input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={100} /></label>
            <label className="field"><span>Unit</span><input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} required /></label>
            <label className="field"><span>{t("module.costPrice")}</span><input type="number" min="0" step="any" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} /></label>
            <label className="field"><span>{t("module.sellingPrice")}</span><input type="number" min="0" step="any" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} required /></label>
            <label className="field"><span>Low-stock alert level</span><input type="number" min="0" step="any" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} /></label>
          </div>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setEditingProductId("")} disabled={saving}>{t("common.cancel")}</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save product"}</button></div>
        </form>
      )}

      {customerFormOpen && section === "customers" && (
        <form className="module-form-card" onSubmit={submitCustomer}>
          <div><p className="eyebrow">CUSTOMER RECORD</p><h2>Add a customer</h2></div>
          <label className="field"><span>{t("cash.myBusiness")}</span><select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} required><option value="" disabled>{t("cash.chooseBusiness")}</option>{workspaces.map((w) => <option key={w.id} value={w.id}>{workspaceLabel(w)}</option>)}</select></label>
          <label className="field"><span>{t("module.customerName")}</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={160} required /></label>
          <label className="field"><span>{t("module.businessOptional")}</span><input value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={160} /></label>
          <label className="field"><span>{t("module.phoneOptional")}</span><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} inputMode="tel" /></label>
          <label className="field"><span>{t("module.emailOptional")}</span><input value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} type="email" /></label>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setCustomerFormOpen(false)} disabled={saving}>{t("common.cancel")}</button><button className="button button-primary" type="submit" disabled={saving || !workspaceId}>{saving ? "Saving…" : "Save customer"}</button></div>
        </form>
      )}

      {photoEditProductId && section === "inventory" && (() => {
        const target = products.find((item) => item.id === photoEditProductId);
        if (!target) return null;
        return (
          <form className="module-form-card product-photo-edit-card" onSubmit={submitReplacementPhoto}>
            <div>
              <p className="eyebrow">PRODUCT PHOTOGRAPHY</p>
              <h2>{target.image_path ? "Replace product photo" : "Add photo to existing product"}</h2>
              <p className="module-helper">Updating the photo for <strong>{target.name}</strong>. The product name, code, stock and prices will stay unchanged.</p>
            </div>
            {target.image_path && <div className="product-photo-current"><span>Current photo</span><ProductPhoto path={target.image_path} name={target.name} className="product-photo-form-preview" loading="eager" /></div>}
            <div className="field product-photo-field">
              <span>Choose a new real photograph</span>
              <div className="product-photo-actions">
                <button className="button button-primary" type="button" onClick={() => editCameraInputRef.current?.click()} disabled={photoSaving}>{t("module.takePhoto")}</button>
                <button className="button button-secondary" type="button" onClick={() => editGalleryInputRef.current?.click()} disabled={photoSaving}>{t("module.fromGallery")}</button>
              </div>
              <input ref={editCameraInputRef} className="product-photo-hidden-input" type="file" accept="image/*" capture="environment" onChange={(event) => setReplacementPhoto(event.target.files?.[0] ?? null)} aria-label="Take a replacement product photo" />
              <input ref={editGalleryInputRef} className="product-photo-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReplacementPhoto(event.target.files?.[0] ?? null)} aria-label="Choose a replacement product photo" />
              {replacementPhotoPreview && <img className="product-photo-form-preview" src={replacementPhotoPreview} alt="Preview of the new original product photo" />}
              {replacementPhoto && <span className="product-photo-selected">Selected: {replacementPhoto.name}</span>}
              <small>Original image only. JPG, PNG or WebP · up to 5 MB. XiAV blocks exact duplicate photos in the same business.</small>
            </div>
            <div className="module-form-actions">
              <button className="button button-secondary" type="button" onClick={() => { setPhotoEditProductId(""); setReplacementPhoto(null); }} disabled={photoSaving}>{t("common.cancel")}</button>
              <button className="button button-primary" type="submit" disabled={photoSaving || !replacementPhoto}>{photoSaving ? "Updating photo…" : "Save product photo"}</button>
            </div>
          </form>
        );
      })()}

      {productFormOpen && section === "inventory" && (
        <form className="module-form-card" onSubmit={submitProduct}>
          <div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>Add a product</h2></div>
          <label className="field"><span>{t("cash.myBusiness")}</span><select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} required><option value="" disabled>{t("cash.chooseBusiness")}</option>{workspaces.filter((w) => ["owner","admin","manager"].includes(w.role)).map((w) => <option key={w.id} value={w.id}>{workspaceLabel(w)}</option>)}</select></label>
          <div className="module-form-grid">
            <label className="field"><span>{t("module.productName")}</span><input value={productName} onChange={(e) => setProductName(e.target.value)} maxLength={160} required /></label>
            <label className="field"><span>{t("module.productCode")}</span><input value={sku} onChange={(e) => setSku(e.target.value)} maxLength={80} required /></label>
            <label className="field"><span>Category (optional)</span><input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={100} /></label>
            <label className="field"><span>Unit</span><input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} required placeholder="kg, bag, box, unit…" /></label>
            <label className="field"><span>{t("module.costPrice")}</span><input type="number" min="0" step="any" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} /></label>
            <label className="field"><span>{t("module.sellingPrice")}</span><input type="number" min="0" step="any" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} required /></label>
            <label className="field"><span>Low-stock alert level</span><input type="number" min="0" step="any" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} /></label>
            <label className="field"><span>Opening stock you have counted</span><input type="number" min="0" step="any" value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} /></label>
            <div className="field product-photo-field">
              <span>Real product photo (optional)</span>
              <div className="product-photo-actions">
                <button className="button button-primary" type="button" onClick={() => cameraInputRef.current?.click()} disabled={saving}>{t("module.takePhoto")}</button>
                <button className="button button-secondary" type="button" onClick={() => galleryInputRef.current?.click()} disabled={saving}>{t("module.fromGallery")}</button>
              </div>
              <input ref={cameraInputRef} className="product-photo-hidden-input" type="file" accept="image/*" capture="environment" onChange={(e) => setProductPhoto(e.target.files?.[0] ?? null)} aria-label="Take a new product photo" />
              <input ref={galleryInputRef} className="product-photo-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProductPhoto(e.target.files?.[0] ?? null)} aria-label="Choose an existing product photo" />
              <small>Use a real photo of the item. Video generation needs this photo. JPG, PNG or WebP · up to 5 MB.</small>
              {productPhoto && <div className="product-photo-selection">
                {productPhotoPreview && <img className="product-photo-form-preview" src={productPhotoPreview} alt="Preview of the actual product photo you selected" />}
                <span className="product-photo-selected">Selected: {productPhoto.name}</span>
                <button className="product-photo-clear" type="button" onClick={() => { setProductPhoto(null); if (cameraInputRef.current) cameraInputRef.current.value = ""; if (galleryInputRef.current) galleryInputRef.current.value = ""; }}>Remove photo</button>
              </div>}
            </div>
          </div>
          <p className="module-helper">Enter only stock you have counted. XiAV saves the product and that quantity together. The owner or manager can add products.</p>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setProductFormOpen(false)} disabled={saving}>{t("common.cancel")}</button><button className="button button-primary" type="submit" disabled={saving || !workspaceId || !productWorkspaceAllowed}>{saving ? "Saving…" : "Save product"}</button></div>
        </form>
      )}

      {receiptFormOpen && section === "inventory" && (
        <form className="module-form-card" onSubmit={submitReceipt}>
          <div><p className="eyebrow">STOCK ARRIVED</p><h2>Stock that has arrived</h2><p className="module-helper">Use this only for goods already in the shop. XiAV will add them to My stock.</p></div>
          <label className="field"><span>Product</span><select value={productId} onChange={(e) => setProductId(e.target.value)} required><option value="">Choose a product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku} · {p.workspace_name}</option>)}</select></label>
          <label className="field"><span>Quantity received</span><input type="number" min="0.000001" step="any" value={receiptQuantity} onChange={(e) => setReceiptQuantity(e.target.value)} required /></label>
          <label className="field"><span>Note (optional)</span><input value={receiptNote} onChange={(e) => setReceiptNote(e.target.value)} maxLength={1000} placeholder="Delivery note or supplier reference" /></label>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setReceiptFormOpen(false)} disabled={saving}>{t("common.cancel")}</button><button className="button button-primary" type="submit" disabled={saving || !productId}>{saving ? "Recording…" : "Confirm stock receipt"}</button></div>
        </form>
      )}

      <div className="module-table-toolbar">
        <label className="module-search"><span className="sr-only">Search {title.toLowerCase()}</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} /></label>
        <span className="module-result-count">{section === "customers" ? filteredCustomers.length : section === "inventory" ? filteredProducts.length : filteredOrders.length} records</span>
      </div>

      {section === "customers" && (
        customers.length === 0 ? <div className="module-empty"><h2>No customers yet</h2><p>Tap Add a customer and write the person’s name. A phone number is helpful but optional.</p><button type="button" className="button button-primary" onClick={() => setCustomerFormOpen(true)}>Add first customer</button></div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Customer</th><th>Business</th><th>Phone / email</th><th>Orders</th><th>Business</th><th>Status</th><th>Manage</th></tr></thead><tbody>{filteredCustomers.map((row) => { const activity = summarizeCustomerActivity(row.id, orders); const workspace = workspaces.find((w) => w.id === row.organization_id); return <tr key={row.id}><td><strong>{row.name}</strong>{activity.repeatCustomer && <small>Repeat customer</small>}{activity.inactiveCustomer && <small>No recent purchase</small>}</td><td>{row.business_name || "—"}</td><td>{row.phone || row.email || "—"}{row.phone && row.email && <small>{row.email}</small>}</td><td>{activity.orderCount}{activity.lastOrderAt && <small>Last {new Date(activity.lastOrderAt).toLocaleDateString("en-UG")}</small>}</td><td>{workspace ? workspaceLabel(workspace) : "Business"}</td><td><span className={row.is_active ? "module-status module-status-active" : "module-status"}>{row.is_active ? "Active" : "Inactive"}</span></td><td><button type="button" className="product-photo-row-action" onClick={() => { setEditingCustomerId(row.id); setCustomerName(row.name); setBusinessName(row.business_name ?? ""); setPhone(row.phone ?? ""); setEmail(row.email ?? ""); setCustomerNotes(row.notes ?? ""); setFollowUpText(followUpDraft({ customerName: row.name, businessName: workspace?.name ?? "your business", lastOrderAt: activity.lastOrderAt })); }}>Edit</button></td></tr>; })}</tbody></table></div>
      )}

      {section === "inventory" && (
        products.length === 0 ? <div className="module-empty"><h2>No products yet</h2><p>Tap Add a product. Write the name, price, and how many you have now.</p><button type="button" className="button button-primary" onClick={() => setProductFormOpen(true)}>Add first product</button></div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Photo</th><th>Product</th><th>Product code</th><th>Business</th><th>Left</th><th>Warn when</th><th>Price</th><th>Status</th><th>Manage</th></tr></thead><tbody>{filteredProducts.map((row) => { const low = row.quantity <= row.reorder_level; const canManagePhoto = ["owner","admin","manager"].includes(workspaces.find((workspace) => workspace.id === row.organization_id)?.role ?? ""); return <tr key={row.id}><td>{row.image_path ? <ProductPhoto path={row.image_path} name={row.name} className="inventory-product-photo" loading="eager" /> : <span className="inventory-product-photo-placeholder">No photo</span>}</td><td><strong>{row.name}</strong><small>{row.category || row.unit}</small></td><td>{row.sku}</td><td>{row.workspace_name}</td><td><strong>{stockLoadFailed ? "—" : `${row.quantity.toLocaleString("en-UG")} ${row.unit}`}</strong></td><td>{row.reorder_level} {row.unit}</td><td>{currencyFormat(Number(row.selling_price),row.currency)}</td><td><span className={low ? "module-status module-status-warning" : "module-status module-status-active"}>{stockLoadFailed ? "Unknown" : low ? "Low stock" : "In stock"}</span></td><td className="module-row-actions">{canManagePhoto && <button type="button" className="product-photo-row-action" onClick={() => { setEditingProductId(row.id); setProductName(row.name); setSku(row.sku); setCategory(row.category ?? ""); setUnit(row.unit); setCostPrice(row.cost_price == null ? "" : String(row.cost_price)); setSellingPrice(String(row.selling_price)); setReorderLevel(String(row.reorder_level)); }}>Edit</button>}{canManagePhoto && <button type="button" className="product-photo-row-action" onClick={() => { setPhotoEditProductId(row.id); setReplacementPhoto(null); if (editCameraInputRef.current) editCameraInputRef.current.value = ""; if (editGalleryInputRef.current) editGalleryInputRef.current.value = ""; }}>{row.image_path ? "Change photo" : "Add photo"}</button>}</td></tr>; })}</tbody></table><p className="module-helper">*Total units combines quantities across products; different units may not be directly comparable.</p></div>
      )}

      {section === "orders" && (
        orders.length === 0 ? <div className="module-empty"><h2>No sales yet</h2><p>Tap New sale, choose a product and quantity, then save. Confirm the sale when it is real.</p><button type="button" className="button button-primary" onClick={() => setOrderFormOpen(true)} disabled={products.length === 0}>Write first sale</button>{products.length === 0 && <small className="module-helper">Add at least one product in My stock before writing a sale.</small>}</div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Sale</th><th>Business</th><th>Customer</th><th>Items</th><th>Date</th><th>Order status</th><th>Payment status</th><th>Received / Refunded</th><th>Balance</th><th>Actions</th></tr></thead><tbody>{filteredOrders.map((row) => { const canRecord = ["confirmed", "processing", "fulfilled"].includes(row.status) && row.payment_status !== "under_review" && row.payment_ledger_available !== false; const received = Number(row.paid_amount ?? 0); const refunded = Number(row.refunded_amount ?? 0); const outstanding = Number(row.outstanding_amount ?? Math.max(Number(row.total_amount) - received + refunded, 0)); const refundable = Number(row.refundable_amount ?? Math.max(received - refunded, 0)); return <tr key={row.id}><td><strong>{row.order_number}</strong></td><td>{(() => { const workspace = workspaces.find((w) => w.id === row.organization_id); return workspace ? workspaceLabel(workspace) : "Workspace"; })()}</td><td>{row.customer_name || "Walk-in"}</td><td><details className="order-item-details"><summary>{row.lines.length} line(s)</summary><div className="order-item-popover">{row.lines.map((line,index) => <div key={`${row.id}-${index}`}><span>{line.product_name_snapshot} × {line.quantity}</span><strong>{currencyFormat(line.quantity * line.unit_price,row.currency)}</strong></div>)}</div></details></td><td>{new Date(row.created_at).toLocaleDateString("en-UG")}</td><td><span className="module-status">{row.status}</span></td><td><span className={row.payment_status === "paid" ? "module-status module-status-active" : "module-status module-status-warning"}>{row.payment_status.replaceAll("_", " ")}</span></td><td><strong>{currencyFormat(received,row.currency)}</strong>{refunded > 0 && <small>Refunded {currencyFormat(refunded,row.currency)}</small>}</td><td><strong>{currencyFormat(outstanding,row.currency)}</strong></td><td className="module-row-actions">{(row.status === "draft" || row.status === "processing") && <button type="button" className="product-photo-row-action" disabled={saving} onClick={() => runOrderAction(row.id, "confirm")}>Confirm sale</button>}{row.status === "confirmed" && <button type="button" className="product-photo-row-action" disabled={saving} onClick={() => runOrderAction(row.id, "fulfill")}>Deliver</button>}{canRecord && outstanding > 0 && <button type="button" className="product-photo-row-action" disabled={saving} onClick={() => openOrderMoneyMovement(row, "payment")}>Record payment</button>}{canRecord && refundable > 0 && <button type="button" className="product-photo-row-action" disabled={saving} onClick={() => openOrderMoneyMovement(row, "refund")}>Record refund</button>}{row.status !== "cancelled" && <button type="button" className="product-photo-row-action" disabled={saving} onClick={() => runOrderAction(row.id, "cancel")}>{t("common.cancel")}</button>}{row.payment_ledger_available === false && <small className="module-helper">Payment ledger unavailable; recording is disabled.</small>}</td></tr>; })}</tbody></table></div>
      )}

      {section === "orders" && paymentOrderId && (() => {
        const order = orders.find((item) => item.id === paymentOrderId);
        if (!order) return null;
        const balance = paymentMovement === "payment"
          ? Number(order.outstanding_amount ?? 0)
          : Number(order.refundable_amount ?? 0);
        return (
          <form className="module-form-card" onSubmit={submitOrderMoneyMovement}>
            <h3>{paymentMovement === "payment" ? "Record money received" : "Record money refunded"}</h3>
            <p className="muted">{order.order_number} · Order total {currencyFormat(Number(order.total_amount), order.currency)}</p>
            <p className="module-helper">{paymentMovement === "payment" ? "Outstanding balance" : "Amount still received and refundable"}: {currencyFormat(balance, order.currency)}. This records what your business received or returned outside XiAV; it does not transfer money or verify a provider settlement.</p>
            <label className="field">
              <span>Amount ({resolveCurrency(order.currency)})</span>
              <input type="number" min="0.01" max={balance} step="0.01" inputMode="decimal" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required />
            </label>
            <label className="field">
              <span>{paymentMovement === "payment" ? "How did the money arrive?" : "How was the refund paid?"}</span>
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)}>
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile money</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="field">
              <span>Transaction reference {["mobile_money", "bank_transfer"].includes(paymentMethod) ? "(required)" : "(optional)"}</span>
              <input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={120} placeholder="Mobile-money or bank reference" required={["mobile_money", "bank_transfer"].includes(paymentMethod)} />
            </label>
            <div className="module-form-actions">
              <button className="button button-secondary" type="button" disabled={saving} onClick={() => { setPaymentOrderId(""); setPaymentRequestKey(""); }}>Cancel</button>
              <button className="button button-primary" type="submit" disabled={saving || !paymentAmount || Number(paymentAmount) > balance}>{saving ? "Saving…" : paymentMovement === "payment" ? "Confirm payment received" : "Confirm refund paid"}</button>
            </div>
          </form>
        );
      })()}

    </section>
  );
}
