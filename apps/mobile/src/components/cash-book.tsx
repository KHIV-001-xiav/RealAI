import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import { ActionButton, Field, Panel, palette } from "./ui";
import {
  CASH_BOOK_EXPENSE_CATEGORIES,
  CASH_BOOK_SALE_CATEGORIES,
  formatMoney,
  resolveCurrency,
  type CashBookKind,
  type CashBookTotals,
} from "../../../../src/lib/cash-book/totals";
import { friendlyError } from "../../../../src/lib/copy/friendly-error";

type Entry = {
  id: string;
  kind: CashBookKind;
  amount: number;
  currency: string;
  description: string;
  category: string | null;
  occurred_on: string;
};

export function CashBookCard({
  organizationId,
  userId,
  role,
  currency,
  today,
  week,
  entries,
  unavailable,
  onSaved,
}: {
  organizationId: string;
  userId: string;
  role: string;
  currency: string;
  today: CashBookTotals;
  week: CashBookTotals;
  entries: Entry[];
  unavailable: boolean;
  onSaved: () => Promise<void>;
}) {
  const canWrite = ["owner", "admin", "manager", "staff"].includes(role);
  const [kind, setKind] = useState<CashBookKind | null>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const categories = kind === "expense" ? CASH_BOOK_EXPENSE_CATEGORIES : CASH_BOOK_SALE_CATEGORIES;

  const save = async () => {
    if (!kind || busy) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice("Enter the amount of money.");
      return;
    }
    if (!description.trim()) {
      setNotice("Write a short note about what this money was for.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from("cash_book_entries").insert({
        organization_id: organizationId,
        kind,
        amount: value,
        currency: resolveCurrency(currency),
        description: description.trim(),
        category: category || null,
        recorded_by: userId,
      });
      if (error) throw error;
      setKind(null);
      setAmount("");
      setDescription("");
      setCategory("");
      setNotice(kind === "sale" ? "Sale saved." : "Expense saved.");
      await onSaved();
    } catch (error) {
      console.error("[XiAV cash book]", error instanceof Error ? error.name : "UnknownError");
      setNotice(friendlyError(error instanceof Error ? error.message : "", "XiAV could not save that money record. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel style={styles.panel}>
      <Text style={styles.title}>Today’s money</Text>
      <Text style={styles.muted}>Tap Sale or Expense. Only fully paid confirmed orders count as money in. Unpaid and partly paid orders are not included.</Text>
      <View style={styles.row}><Text style={styles.muted}>Money in</Text><Text style={styles.strong}>{formatMoney(today.moneyIn, currency)}</Text></View>
      <View style={styles.row}><Text style={styles.muted}>Money out</Text><Text style={styles.strong}>{formatMoney(today.moneyOut, currency)}</Text></View>
      <View style={styles.row}><Text style={styles.muted}>What you kept</Text><Text style={styles.strong}>{formatMoney(today.kept, currency)}</Text></View>
      <View style={styles.row}><Text style={styles.muted}>This week kept</Text><Text style={styles.strong}>{formatMoney(week.kept, currency)}</Text></View>
      {unavailable ? (
        <Text style={styles.muted}>Extra sales and expenses need a small database update. Fully paid confirmed orders still count as money in.</Text>
      ) : canWrite ? (
        <>
          <View style={styles.taps}>
            <View style={{ flex: 1 }}><ActionButton title="Sale" onPress={() => setKind("sale")} /></View>
            <View style={{ flex: 1 }}><ActionButton title="Expense" onPress={() => setKind("expense")} variant="secondary" /></View>
          </View>
          {kind ? (
            <View style={{ gap: 10 }}>
              <Field label="AMOUNT" value={amount} onChangeText={setAmount} placeholder="e.g. 15000" keyboardType="decimal-pad" />
              <Field label="WHAT WAS IT FOR?" value={description} onChangeText={setDescription} placeholder={kind === "sale" ? "e.g. maize flour" : "e.g. transport"} />
              <Text style={styles.kicker}>CATEGORY (OPTIONAL)</Text>
              <View style={styles.chips}>
                {categories.map((item) => (
                  <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipOn]}>
                    <Text style={styles.chipText}>{item}</Text>
                  </Pressable>
                ))}
              </View>
              <ActionButton title="Save" onPress={() => void save()} loading={busy} />
              <ActionButton title="Cancel" onPress={() => setKind(null)} variant="quiet" />
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.muted}>This account can look at money records, but cannot save new ones.</Text>
      )}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {entries.slice(0, 5).map((entry) => (
        <View key={entry.id} style={styles.row}>
          <Text style={styles.muted}>{entry.kind === "sale" ? "In" : "Out"} · {entry.description}</Text>
          <Text style={styles.strong}>{formatMoney(Number(entry.amount), entry.currency)}</Text>
        </View>
      ))}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  title: { color: palette.text, fontSize: 16, fontWeight: "800" },
  muted: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  strong: { color: palette.text, fontSize: 13, fontWeight: "800" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  taps: { flexDirection: "row", gap: 8 },
  kicker: { color: palette.subtle, fontSize: 10, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: palette.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 8 },
  chipOn: { borderColor: palette.cyan, backgroundColor: "rgba(72,213,213,.12)" },
  chipText: { color: palette.text, fontSize: 11, fontWeight: "700" },
  notice: { color: palette.amber, fontSize: 12 },
});
