import { formatMoney, type CashBookTotals } from "./totals";
import { toSpokenText } from "../speech/to-spoken-text";

export function buildDailySpokenSummary(input: {
  itemsSold: number;
  today: CashBookTotals;
  lowStockNames: string[];
  inactiveCustomerCount: number;
  locale?: "en" | "lg" | "sw";
  copy?: {
    soldKept: string;
    soldKeptMany: string;
    moneyKept: string;
    moneyOut: string;
    oneLow: string;
    manyLow: string;
    inactiveOne: string;
    inactiveMany: string;
  };
}): string {
  const kept = formatMoney(input.today.kept, input.today.currency);
  const moneyIn = formatMoney(input.today.moneyIn, input.today.currency);
  const moneyOut = formatMoney(input.today.moneyOut, input.today.currency);
  const copy = input.copy;
  const soldLine = input.itemsSold > 0
    ? (copy
      ? (input.itemsSold === 1 ? copy.soldKept : copy.soldKeptMany).replace("{count}", String(input.itemsSold)).replace("{kept}", kept)
      : "Today you sold " + input.itemsSold + " item" + (input.itemsSold === 1 ? "" : "s") + " and kept " + kept + ".")
    : (copy
      ? copy.moneyKept.replace("{in}", moneyIn).replace("{kept}", kept)
      : "Today money in is " + moneyIn + ". You kept " + kept + ".");
  const spentLine = copy ? copy.moneyOut.replace("{out}", moneyOut) : "Money out today is " + moneyOut + ".";
  const stockLine = input.lowStockNames.length
    ? (copy
      ? (input.lowStockNames.length > 1 ? copy.manyLow : copy.oneLow).replace("{name}", input.lowStockNames[0])
      : input.lowStockNames[0] + (input.lowStockNames.length > 1 ? " and other items are" : " is") + " running low.")
    : "";
  const customerLine = input.inactiveCustomerCount > 0
    ? (copy
      ? (input.inactiveCustomerCount === 1 ? copy.inactiveOne : copy.inactiveMany).replace("{count}", String(input.inactiveCustomerCount))
      : input.inactiveCustomerCount + " customer" + (input.inactiveCustomerCount === 1 ? " has" : "s have") + " not bought in a while.")
    : "";
  return toSpokenText([soldLine, spentLine, stockLine, customerLine].filter(Boolean).join(" "));
}
