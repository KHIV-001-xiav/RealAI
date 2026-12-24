import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, Share, StyleSheet, Switch, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import { ActionButton, Badge, EmptyState, Field, PageScroll, Panel, SectionTitle, palette } from "./ui";
import { formatMoney, resolveCurrency } from "../../../../src/lib/cash-book/totals";

type Workspace = {
  id: string;
  name: string;
  slug: string;
  default_currency: string;
  role: string;
};

type Product = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  selling_price: number;
};

type StorefrontSettings = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string;
  whatsapp_phone: string | null;
  currency: string;
  is_published: boolean;
};

type RequestLine = { product_id: string; quantity: number | string };
type StorefrontRequest = {
  id: string;
  request_number: string;
  customer_name: string;
  customer_phone: string;
  customer_note: string;
  items: RequestLine[];
  estimated_total: number;
  currency: string;
  status: "new" | "converted" | "declined" | string;
  order_id: string | null;
  created_at: string;
};

type Props = {
  workspace: Workspace;
  products: Product[];
  onChanged: () => Promise<void>;
};

const STORE_BASE_URL = "https://xiav-business.vercel.app";

const canManageStore = (role: string) => ["owner", "admin", "manager"].includes(role);
const canManageRequests = (role: string) => ["owner", "admin", "manager", "staff"].includes(role);
const slugify = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/g, "");
const money = (value: number | string, currency: string) =>
  formatMoney(Number(value) || 0, resolveCurrency(currency));
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-UG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

export function StorefrontManager({ workspace, products, onChanged }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storeName, setStoreName] = useState(workspace.name);
  const [storeSlug, setStoreSlug] = useState(slugify(workspace.slug));
  const [description, setDescription] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [published, setPublished] = useState(false);
  const [hasSettings, setHasSettings] = useState(false);
  const [requests, setRequests] = useState<StorefrontRequest[]>([]);
  const [requestError, setRequestError] = useState("");
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const activeProducts = products.length;
  const storeUrl = STORE_BASE_URL + "/store/" + encodeURIComponent(storeSlug);
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { data: setting, error: settingError } = await supabase
        .from("storefront_settings")
        .select("organization_id,store_slug,store_name,description,whatsapp_phone,currency,is_published")
        .eq("organization_id", workspace.id)
        .maybeSingle();

      if (settingError) throw settingError;

      if (setting) {
        const row = setting as StorefrontSettings;
        setStoreName(row.store_name);
        setStoreSlug(row.store_slug);
        setDescription(row.description ?? "");
        setWhatsappPhone(row.whatsapp_phone ?? "");
        setPublished(Boolean(row.is_published));
        setHasSettings(true);
      } else {
        setStoreName(workspace.name);
        setStoreSlug(slugify(workspace.slug));
        setDescription("");
        setWhatsappPhone("");
        setPublished(false);
        setHasSettings(false);
      }

      if (canManageRequests(workspace.role)) {
        const { data: rows, error } = await supabase
          .from("storefront_order_requests")
          .select("id,request_number,customer_name,customer_phone,customer_note,items,estimated_total,currency,status,order_id,created_at")
          .eq("organization_id", workspace.id)
          .order("created_at", { ascending: false })
          .limit(100);

        if (error) {
          setRequests([]);
          setRequestError("Customer requests could not be loaded. Check your connection and try again.");
        } else {
          setRequests((rows ?? []) as StorefrontRequest[]);
          setRequestError("");
        }
      } else {
        setRequests([]);
        setRequestError("Customer requests are available to workspace owners, administrators, managers and staff.");
      }
    } catch {
      setNotice("XiAV could not load the storefront settings. Your existing records have not been changed.");
    } finally {
      setLoading(false);
    }
  }, [workspace.id, workspace.name, workspace.slug, workspace.role]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveSettings = async () => {
    if (!canManageStore(workspace.role)) {
      setNotice("Only owners, administrators and managers can change storefront settings.");
      return;
    }

    const name = storeName.trim();
    const slug = slugify(storeSlug);
    const details = description.trim();
    const phone = whatsappPhone.trim() ? whatsappPhone.replace(/\D/g, "") : null;

    if (name.length < 2 || name.length > 120) {
      setNotice("Store name must contain between 2 and 120 characters.");
      return;
    }
    if (slug.length < 2 || slug.length > 80 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      setNotice("Use a store link with at least 2 letters or numbers. Spaces become hyphens.");
      return;
    }
    if (details.length > 500) {
      setNotice("The store description must be 500 characters or fewer.");
      return;
    }
    if (phone !== null && !/^[0-9]{8,15}$/.test(phone)) {
      setNotice("Enter a WhatsApp number with country code using 8 to 15 digits, or leave it blank.");
      return;
    }
    if (published && activeProducts === 0) {
      setNotice("Add at least one active product before publishing your storefront.");
      return;
    }

    setSaving(true);
    setNotice("");
    try {
      const { error } = await supabase.from("storefront_settings").upsert(
        {
          organization_id: workspace.id,
          store_slug: slug,
          store_name: name,
          description: details,
          whatsapp_phone: phone,
          currency: resolveCurrency(workspace.default_currency),
          is_published: published,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id" },
      );

      if (error) {
        if (error.code === "23505") {
          setNotice("That store link is already in use. Choose a different link.");
        } else if (error.code === "42501") {
          setNotice("Your workspace role does not allow storefront changes.");
        } else {
          setNotice("XiAV could not save these storefront settings. Please try again.");
        }
        return;
      }

      setStoreSlug(slug);
      setHasSettings(true);
      setNotice(published ? "Your storefront is published." : "Your storefront settings are saved.");
      await refresh();
    } catch {
      setNotice("XiAV could not save these storefront settings. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const shareStore = async () => {
    if (!hasSettings || !published) {
      setNotice("Save and publish your storefront before sharing its link.");
      return;
    }
    try {
      await Share.share({
        title: storeName + " on XiAV",
        message: "Visit " + storeName + " on XiAV: " + storeUrl,
        url: storeUrl,
      });
    } catch {
      setNotice("The share sheet could not be opened. You can copy the store link from the preview below.");
    }
  };

  const manageRequest = async (request: StorefrontRequest, action: "accept" | "decline") => {
    if (!canManageRequests(workspace.role)) {
      setNotice("Your workspace role cannot manage customer requests.");
      return;
    }
    setBusyRequestId(request.id);
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("manage_storefront_order_request", {
        p_request_id: request.id,
        p_action: action,
      });
      if (error) {
        const message = error.message.toLowerCase();
        if (message.includes("permission")) {
          throw new Error("Your workspace role does not allow this action.");
        }
        if (message.includes("already declined")) {
          throw new Error("This request has already been declined.");
        }
        throw new Error("XiAV could not complete this request. Refresh the page and try again.");
      }

      const result = data as { request_number?: string; order_number?: string } | null;
      setNotice(action === "decline"
        ? "Request " + (result?.request_number ?? request.request_number) + " declined."
        : result?.order_number
          ? "Request accepted. Draft order " + result.order_number + " was created. No payment or stock movement was recorded."
          : "Request accepted and converted into a draft order. No payment or stock movement was recorded.");

      await refresh();
      if (action === "accept") await onChanged();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "XiAV could not complete this request.");
      await refresh();
    } finally {
      setBusyRequestId(null);
    }
  };

  const confirmRequestAction = (request: StorefrontRequest, action: "accept" | "decline") => {
    if (action === "accept") {
      Alert.alert(
        "Accept customer request?",
        "XiAV will create a draft order for your team to review. This will not collect payment, reserve stock or confirm delivery.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Create draft order", onPress: () => void manageRequest(request, "accept") },
        ],
      );
    } else {
      Alert.alert(
        "Decline this request?",
        "The customer request will be marked as declined. No order or payment will be created.",
        [
          { text: "Keep request", style: "cancel" },
          { text: "Decline request", style: "destructive", onPress: () => void manageRequest(request, "decline") },
        ],
      );
    }
  };

  return (
    <PageScroll>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>CUSTOMER-FACING BUSINESS</Text>
        <Text style={styles.title}>Your storefront</Text>
        <Text style={styles.subtitle}>Publish your active catalogue and receive customer order requests in XiAV.</Text>
      </View>

      {notice ? (
        <Pressable style={styles.notice} onPress={() => setNotice("")} accessibilityRole="button" accessibilityLabel="Dismiss message">
          <Text style={styles.noticeText}>{notice}</Text>
          <Text style={styles.dismiss}>×</Text>
        </Pressable>
      ) : null}

      {loading ? (
        <Panel><Text style={styles.body}>Loading storefront settings…</Text></Panel>
      ) : (
        <>
          <Panel>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.panelTitle}>Public store</Text>
                <Text style={styles.body}>Your customers can browse products without signing in.</Text>
              </View>
              <Badge tone={published ? "green" : "neutral"}>{published ? "Published" : "Not published"}</Badge>
            </View>

            <Field label="STORE NAME" value={storeName} onChangeText={setStoreName} placeholder="Your business name" />
            <Field label="STORE LINK" value={storeSlug} onChangeText={setStoreSlug} placeholder="your-business" autoCapitalize="none" />
            <Field label="DESCRIPTION" value={description} onChangeText={setDescription} placeholder="Tell customers what your business offers" multiline />
            <Field label="WHATSAPP NUMBER (OPTIONAL)" value={whatsappPhone} onChangeText={setWhatsappPhone} placeholder="2567XXXXXXXX" keyboardType="phone-pad" autoCapitalize="none" />
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.label}>Publish storefront</Text>
                <Text style={styles.body}>Only active products appear in the public catalogue.</Text>
              </View>
              <Switch
                value={published}
                onValueChange={setPublished}
                disabled={!canManageStore(workspace.role)}
                trackColor={{ false: "#30445D", true: "#247C83" }}
                thumbColor={published ? palette.cyan : "#B5C3D2"}
                accessibilityLabel="Publish storefront"
              />
            </View>
            {!canManageStore(workspace.role) ? (
              <Text style={styles.helper}>Only owners, administrators and managers can edit or publish this storefront.</Text>
            ) : null}
            <ActionButton title="Save storefront" onPress={() => void saveSettings()} loading={saving} disabled={!canManageStore(workspace.role)} />
            <View style={styles.catalogueSummary}>
              <Text style={styles.body}>Active products in catalogue</Text>
              <Text style={styles.count}>{activeProducts}</Text>
            </View>
            {activeProducts > 0 ? products.slice(0, 4).map((product) => (
              <View style={styles.productRow} key={product.id}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.productName}>{product.name}</Text>
                  <Text style={styles.helper}>{product.sku} · {product.unit}</Text>
                </View>
                <Text style={styles.price}>{money(product.selling_price, workspace.default_currency)}</Text>
              </View>
            )) : (
              <EmptyState title="No active products yet" detail="Add products in Stock. They will appear in your customer catalogue after you publish the store." />
            )}
          </Panel>

          {hasSettings && published ? (
            <Panel>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.panelTitle}>Your public link</Text>
                  <Text style={styles.body}>{storeUrl}</Text>
                </View>
                <Badge tone="green">Live</Badge>
              </View>
              <ActionButton title="Share storefront" onPress={() => void shareStore()} />
              <ActionButton title="Open public storefront" onPress={() => void Linking.openURL(storeUrl)} variant="secondary" />
            </Panel>
          ) : (
            <Panel>
              <Text style={styles.panelTitle}>Almost ready to share</Text>
              <Text style={styles.body}>Save your settings and publish the store to make its catalogue available to customers.</Text>
            </Panel>
          )}
        </>
      )}

      <SectionTitle title="Customer requests" detail="Requests submitted from your public storefront." />
      {requestError ? (
        <Panel><Text style={styles.body}>{requestError}</Text></Panel>
      ) : requests.length ? requests.map((request) => {
        const lines = Array.isArray(request.items) ? request.items : [];
        return (
          <Panel key={request.id}>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.panelTitle}>{request.request_number}</Text>
                <Text style={styles.helper}>{dateLabel(request.created_at)}</Text>
              </View>
              <Badge tone={request.status === "converted" ? "green" : request.status === "declined" ? "red" : "amber"}>{request.status}</Badge>
            </View>
            <Text style={styles.customerName}>{request.customer_name}</Text>
            <Text style={styles.body}>{request.customer_phone}</Text>
            {lines.map((line, index) => {
              const product = productById.get(line.product_id);
              return (
                <View style={styles.requestLine} key={line.product_id + "-" + index}>
                  <Text style={styles.body}>{product?.name ?? "Catalogue item"}</Text>
                  <Text style={styles.productName}>{Number(line.quantity).toLocaleString("en-UG")} {product?.unit ?? ""}</Text>
                </View>
              );
            })}
            <View style={styles.totalRow}>
              <Text style={styles.body}>Estimated total</Text>
              <Text style={styles.price}>{money(request.estimated_total, request.currency)}</Text>
            </View>
            {request.customer_note ? <Text style={styles.note}>“{request.customer_note}”</Text> : null}
            {request.status === "new" && canManageRequests(workspace.role) ? (
              <View style={styles.actionsRow}>
                <View style={{ flex: 1 }}>
                  <ActionButton
                    title={busyRequestId === request.id ? "Working…" : "Accept"}
                    onPress={() => confirmRequestAction(request, "accept")}
                    loading={busyRequestId === request.id}
                    disabled={busyRequestId !== null}
                    compact
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <ActionButton
                    title="Decline"
                    onPress={() => confirmRequestAction(request, "decline")}
                    variant="danger"
                    disabled={busyRequestId !== null}
                    compact
                  />
                </View>
              </View>
            ) : null}
            {request.status === "converted" ? <Text style={styles.helper}>Converted to a draft order. Payment and fulfilment remain separate.</Text> : null}
          </Panel>
        );
      }) : (
        <Panel><EmptyState title="No customer requests yet" detail={published ? "New requests from your public store will appear here." : "Publish your store to start receiving customer order requests."} /></Panel>
      )}
      <ActionButton title="Refresh storefront" onPress={() => void refresh()} variant="secondary" disabled={loading || saving || busyRequestId !== null} />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6, marginTop: 5 },
  eyebrow: { color: palette.cyan, fontSize: 9, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: palette.text, fontSize: 29, fontWeight: "900", letterSpacing: -0.8 },
  subtitle: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  panelTitle: { color: palette.text, fontSize: 15, fontWeight: "800" },
  body: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  label: { color: palette.text, fontSize: 12, fontWeight: "800" },
  helper: { color: palette.subtle, fontSize: 10, lineHeight: 15 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7 },
  catalogueSummary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8, borderTopWidth: 1, borderTopColor: palette.line },
  count: { color: palette.cyan, fontSize: 19, fontWeight: "900" },
  productRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: palette.line },
  productName: { color: palette.text, fontSize: 12, fontWeight: "700" },
  price: { color: palette.text, fontSize: 12, fontWeight: "800" },
  requestLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: palette.line },
  customerName: { color: palette.text, fontSize: 14, fontWeight: "800" },
  totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 9 },
  note: { color: palette.muted, fontSize: 11, fontStyle: "italic", lineHeight: 17, paddingTop: 5 },
  actionsRow: { flexDirection: "row", gap: 9, paddingTop: 6 },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(72,213,213,.25)", backgroundColor: "rgba(72,213,213,.08)" },
  noticeText: { flex: 1, color: palette.text, fontSize: 11, lineHeight: 16 },
  dismiss: { color: palette.muted, fontSize: 22 },
});
