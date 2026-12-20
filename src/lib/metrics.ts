import { addMonths, format } from "date-fns";
import { addDays } from "date-fns";
import type { Expense, Payment, Settings } from "./types";
import { actualAmount, daysUntil, isOpen, isOverdue, monthKey, pctChange, todayISO } from "./utils";

export interface ExpenseStats {
  paidCount: number;
  lastActual?: number;
  previousActual?: number;
  average?: number;
  variancePct?: number; // last actual vs expected
  changePct?: number; // last actual vs previous actual
  flagged: boolean;
  totalPaid: number;
}

export function expenseStats(e: Expense, payments: Payment[], settings: Settings): ExpenseStats {
  const paid = payments
    .filter((p) => p.expenseId === e.id && (p.status === "paid" || p.status === "reconciled"))
    .sort((a, b) => (a.paidDate || a.dueDate).localeCompare(b.paidDate || b.dueDate));
  const amounts = paid.map(actualAmount);
  const last = amounts[amounts.length - 1];
  const prev = amounts[amounts.length - 2];
  const avg = amounts.length ? amounts.reduce((a, b) => a + b, 0) / amounts.length : undefined;
  const variancePct = pctChange(last, e.expectedAmount);
  const changePct = pctChange(last, prev);
  const threshold = e.varianceThresholdPct ?? settings.varianceThresholdPct;
  const overMax = e.maxAmount !== undefined && e.maxAmount > 0 && last !== undefined && last > e.maxAmount;
  const flagged =
    e.costType === "variable" &&
    last !== undefined &&
    ((variancePct !== undefined && variancePct > threshold) || (changePct !== undefined && changePct > threshold) || overMax);
  return { paidCount: paid.length, lastActual: last, previousActual: prev, average: avg, variancePct, changePct, flagged, totalPaid: amounts.reduce((a, b) => a + b, 0) };
}

export function last12Months(endKey?: string) {
  const end = endKey ? new Date(endKey + "-01") : new Date();
  const out: string[] = [];
  for (let i = 11; i >= 0; i--) out.push(format(addMonths(end, -i), "yyyy-MM"));
  return out;
}

export function needsInvoice(p: Payment, e: Expense | undefined, windowDays: number) {
  if (!e || !e.invoiceRequired) return false;
  if (p.status === "cancelled") return false;
  if (p.invoiceDocId || p.invoiceNumber) return false;
  return daysUntil(p.dueDate) <= windowDays;
}

export interface Alert {
  id: string;
  tone: "red" | "orange" | "blue";
  title: string;
  detail: string;
  href: string;
}

export function buildAlerts(
  expenses: Expense[],
  payments: Payment[],
  settings: Settings,
  expMap: Map<string, Expense>,
  isManager: boolean,
  simple = false,
): Alert[] {
  const alerts: Alert[] = [];
  const today = todayISO();
  for (const p of payments) {
    const e = expMap.get(p.expenseId);
    const name = e?.name ?? "Payment";
    if (isOverdue(p)) {
      alerts.push({ id: "od-" + p.id, tone: "red", title: `Overdue: ${name}`, detail: `Was due ${p.dueDate}`, href: `/payments/?focus=${p.id}` });
    } else if (isOpen(p) && daysUntil(p.dueDate) <= 3) {
      alerts.push({ id: "due-" + p.id, tone: "orange", title: `Due soon: ${name}`, detail: `Due ${p.dueDate === today ? "today" : p.dueDate}`, href: `/payments/?focus=${p.id}` });
    }
    if (!simple && isManager && p.status === "prepared") {
      alerts.push({ id: "ap-" + p.id, tone: "blue", title: `Awaiting approval: ${name}`, detail: `Due ${p.dueDate}`, href: `/payments/?focus=${p.id}` });
    }
    if (!simple && isOpen(p) && needsInvoice(p, e, 3) && p.status === "awaiting_invoice") {
      alerts.push({ id: "inv-" + p.id, tone: "orange", title: `Invoice missing: ${name}`, detail: `Payment due ${p.dueDate}`, href: `/payments/?tab=invoices&focus=${p.id}` });
    }
  }
  const renewalLimit = format(addDays(new Date(), settings.renewalAlertDays), "yyyy-MM-dd");
  for (const e of expenses) {
    if (e.status !== "active" || e.archived) continue;
    if (e.renewalDate && e.renewalDate >= today && e.renewalDate <= renewalLimit) {
      const noticeBy = e.noticePeriodDays ? format(addDays(new Date(e.renewalDate), -e.noticePeriodDays), "yyyy-MM-dd") : undefined;
      alerts.push({
        id: "ren-" + e.id,
        tone: noticeBy && noticeBy <= today ? "red" : "blue",
        title: `Renewal: ${e.name}`,
        detail: `Renews ${e.renewalDate}${noticeBy ? ` · notice by ${noticeBy}` : ""}`,
        href: `/expenses/view/?id=${e.id}`,
      });
    }
    const s = expenseStats(e, payments, settings);
    if (s.flagged) {
      alerts.push({
        id: "var-" + e.id,
        tone: "orange",
        title: `Spending increase: ${e.name}`,
        detail: `Last ${s.lastActual?.toFixed(2)} vs expected ${e.expectedAmount}${s.variancePct !== undefined ? ` (${s.variancePct > 0 ? "+" : ""}${s.variancePct.toFixed(0)}%)` : ""}`,
        href: `/expenses/view/?id=${e.id}`,
      });
    }
  }
  const order = { red: 0, orange: 1, blue: 2 };
  return alerts.sort((a, b) => order[a.tone] - order[b.tone]);
}

export const paidMonth = (p: Payment) => monthKey(p.paidDate || p.dueDate);
