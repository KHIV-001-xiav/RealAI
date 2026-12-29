import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Share, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import { ActionButton, Badge, EmptyState, PageScroll, Panel, SectionTitle, palette } from "./ui";

type Workspace = { id: string; name: string; role: string };

type ApprovalRow = {
  id: string;
  requested_by: string;
  action_type: string;
  status: string;
  title: string;
  explanation: string;
  created_at: string;
  decided_at: string | null;
  result: { message?: string; paymentUrl?: string } | null;
};

type Decision = "approved" | "rejected" | "cancelled";

const canDecide = (role: string) => ["owner", "admin", "manager"].includes(role);

function readableDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Recently"
    : date.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

export function MobileApprovalsInbox({
  workspace,
  userId,
  accessToken,
  apiBaseUrl,
  onChanged,
}: {
  workspace: Workspace;
  userId: string;
  accessToken: string;
  apiBaseUrl?: string;
  onChanged?: () => void | Promise<void>;
}) {
  const [items, setItems] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const selection = "id,requested_by,action_type,status,title,explanation,created_at,decided_at,result";
      const [pendingResult, historyResult] = await Promise.all([
        supabase
          .from("approval_requests")
          .select(selection)
          .eq("organization_id", workspace.id)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("approval_requests")
          .select(selection)
          .eq("organization_id", workspace.id)
          .neq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (pendingResult.error || historyResult.error) throw pendingResult.error || historyResult.error;
      setItems([
        ...((pendingResult.data ?? []) as ApprovalRow[]),
        ...((historyResult.data ?? []) as ApprovalRow[]),
      ]);
    } catch {
      setNotice("XiAV could not load this business's approval inbox. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [workspace.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pending = useMemo(() => items.filter((item) => item.status === "pending"), [items]);
  const history = useMemo(() => items.filter((item) => item.status !== "pending").slice(0, 20), [items]);
  const manager = canDecide(workspace.role);
  const decisionApiBase = apiBaseUrl?.trim().replace(/\/+$/, "") ?? "";

  const decide = async (approvalId: string, decision: Decision) => {
    if (busyId) return;
    if (!decisionApiBase) {
      setNotice("Approval decisions are not connected to this build's API. Development approvals will not be sent to production. No change was made.");
      return;
    }
    setBusyId(approvalId);
    setNotice(decision === "approved" ? "XiAV is applying the approved action…" : "Saving your decision…");
    try {
      const response = await fetch(decisionApiBase + "/api/approvals/decision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + accessToken,
        },
        body: JSON.stringify({ approvalId, decision }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; message?: string; paymentUrl?: string } | null;
      if (!response.ok || !result?.ok) {
        setNotice(result?.message || "XiAV could not complete that decision. Refresh the inbox and try again.");
        return;
      }
      setNotice(result.message || "Your decision has been saved.");
      await refresh();
      await onChanged?.();
    } catch {
      setNotice("XiAV could not reach the approval service. Check your connection; refresh before trying again.");
    } finally {
      setBusyId("");
    }
  };

  const sharePaymentLink = async (url: string) => {
    try {
      await Share.share({ message: url });
      setNotice("Your phone opened its sharing options. XiAV has not sent the link on its own.");
    } catch {
      setNotice("The sharing screen could not be opened. You can select and copy the link above.");
    }
  };

  return (
    <PageScroll>
      <View style={{ gap: 5 }}>
        <Text style={{ color: palette.cyan, fontSize: 9, fontWeight: "900", letterSpacing: 1.2 }}>BUSINESS CONTROL</Text>
        <Text style={{ color: palette.text, fontSize: 28, fontWeight: "900" }}>Needs your OK</Text>
        <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 18 }}>
          {workspace.name}. XiAV prepares actions; your authorised team decides what happens next.
        </Text>
      </View>

      {notice ? (
        <Panel>
          <Text accessibilityRole="alert" style={{ color: palette.muted, fontSize: 12, lineHeight: 18 }}>{notice}</Text>
        </Panel>
      ) : null}
      {!decisionApiBase ? (
        <Panel>
          <Text style={{ color: palette.amber, fontSize: 12, lineHeight: 18 }}>
            This build can display approval requests, but approval, rejection and cancellation are unavailable until a matching development API is configured. No development request will be sent to production.
          </Text>
        </Panel>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionTitle title="Waiting for approval" detail={loading ? "Checking the latest requests…" : pending.length + " request(s) waiting"} />
        {loading && items.length === 0 ? (
          <Panel><Text style={{ color: palette.muted, fontSize: 12 }}>Loading approval requests…</Text></Panel>
        ) : pending.length === 0 ? (
          <Panel><EmptyState title="Nothing is waiting" detail="When XiAV prepares a business action, it will appear here for the right person to review."/></Panel>
        ) : pending.map((item) => {
          const canCancel = manager || item.requested_by === userId;
          return (
            <Panel key={item.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Badge tone="amber">Needs approval</Badge>
                <Text style={{ color: palette.subtle, fontSize: 10 }}>{readableDate(item.created_at)}</Text>
              </View>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: "800" }}>{item.title}</Text>
              <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 19 }}>{item.explanation}</Text>
              <Text style={{ color: palette.subtle, fontSize: 10, textTransform: "capitalize" }}>{item.action_type.replaceAll("_", " ")}</Text>
              {manager ? (
                <>
                  <ActionButton title={busyId === item.id ? "Working…" : "Approve and do it"} onPress={() => void decide(item.id, "approved")} disabled={Boolean(busyId) || !decisionApiBase} loading={busyId === item.id}/>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <ActionButton title="Reject" variant="danger" compact onPress={() => void decide(item.id, "rejected")} disabled={Boolean(busyId) || !decisionApiBase}/>
                    </View>
                    {canCancel ? <View style={{ flex: 1 }}>
                      <ActionButton title="Cancel request" variant="quiet" compact onPress={() => void decide(item.id, "cancelled")} disabled={Boolean(busyId) || !decisionApiBase}/>
                    </View> : null}
                  </View>
                </>
              ) : canCancel ? (
                <ActionButton title="Cancel my request" variant="quiet" compact onPress={() => void decide(item.id, "cancelled")} disabled={Boolean(busyId)}/>
              ) : (
                <Text style={{ color: palette.amber, fontSize: 11 }}>Waiting for a workspace owner, admin or manager.</Text>
              )}
            </Panel>
          );
        })}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Recent decisions" detail="The latest completed, rejected and cancelled requests."/>
        {history.length === 0 ? (
          <Panel><Text style={{ color: palette.muted, fontSize: 12 }}>No approval history yet.</Text></Panel>
        ) : history.map((item) => {
          const paymentUrl = typeof item.result?.paymentUrl === "string" ? item.result.paymentUrl : "";
          const statusTone = item.status === "executed" ? "green" : item.status === "failed" ? "red" : "neutral";
          return (
            <Panel key={item.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Badge tone={statusTone}>{item.status === "approved" ? "approved · processing" : item.status.replaceAll("_", " ")}</Badge>
                <Text style={{ color: palette.subtle, fontSize: 10 }}>{readableDate(item.decided_at || item.created_at)}</Text>
              </View>
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: "800" }}>{item.title}</Text>
              <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 18 }}>
                {item.status === "approved"
                  ? "This action was approved and may still be processing. Do not approve it again."
                  : item.result?.message || item.explanation}
              </Text>
              {paymentUrl ? (
                <View style={{ gap: 8, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.background }}>
                  <Text style={{ color: palette.green, fontSize: 11, fontWeight: "800" }}>Payment link ready</Text>
                  <Text selectable style={{ color: palette.blueLight, fontSize: 12, lineHeight: 18 }}>{paymentUrl}</Text>
                  <ActionButton title="Share payment link" variant="secondary" compact onPress={() => void sharePaymentLink(paymentUrl)}/>
                  <Text style={{ color: palette.subtle, fontSize: 10 }}>Your phone opens the share sheet. XiAV never sends it automatically.</Text>
                </View>
              ) : null}
            </Panel>
          );
        })}
      </View>

      <ActionButton title={loading ? "Refreshing…" : "Refresh approvals"} variant="quiet" onPress={() => void refresh()} loading={loading}/>
    </PageScroll>
  );
}
