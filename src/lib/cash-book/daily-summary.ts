import { formatMoney, type CashBookTotals } from "./totals";
import { toSpokenText } from "../speech/to-spoken-text";

export function buildDailySpokenSummary(input: {
  itemsSold: number;
  today: CashBookTotals;
  lowStockNames: string[];
  inactiveCustomerCount: number;
}): string {
  const kept = formatMoney(input.today.kept, input.today.currency);
  const moneyIn = formatMoney(input.today.moneyIn, input.today.currency);
  const moneyOut = formatMoney(input.today.moneyOut, input.today.currency);
  const soldLine = input.itemsSold > 0
    ? "Today you sold " + input.itemsSold + " item" + (input.itemsSold === 1 ? "" : "s") + " and kept " + kept + "."
    : "Today money in is " + moneyIn + ". You kept " + kept + ".";
  const spentLine = "Money out today is " + moneyOut + ".";
  const stockLine = input.lowStockNames.length
    ? input.lowStockNames[0] + (input.lowStockNames.length > 1 ? " and other items are" : " is") + " running low."
    : "";
  const customerLine = input.inactiveCustomerCount > 0
    ? input.inactiveCustomerCount + " customer" + (input.inactiveCustomerCount === 1 ? " has" : "s have") + " not bought in a while."
    : "";
  return toSpokenText([soldLine, spentLine, stockLine, customerLine].filter(Boolean).join(" "));
}
