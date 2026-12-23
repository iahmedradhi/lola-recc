import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { addDays, addMonths, addWeeks, differenceInCalendarDays, format, parseISO } from "date-fns";
import { DOC_TYPES, FREQUENCIES, PAYMENT_METHODS, PAYMENT_STATUSES, ROLES } from "./constants";
import type { Expense, Frequency, Payment, PaymentStatus, Settings } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const todayISO = () => format(new Date(), "yyyy-MM-dd");
export const nowISO = () => new Date().toISOString();
export const monthKey = (iso: string) => iso.slice(0, 7);
export const currentMonth = () => format(new Date(), "yyyy-MM");

export function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), "dd MMM yyyy");
  } catch {
    return iso;
  }
}
export function fmtDateTime(iso?: string) {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), "dd MMM yyyy, HH:mm");
  } catch {
    return iso;
  }
}
export function fmtMonth(key: string) {
  try {
    return format(parseISO(key + "-01"), "MMM yyyy");
  } catch {
    return key;
  }
}

const DECIMALS: Record<string, number> = { BHD: 3, KWD: 3, OMR: 3 };
export function fmtMoney(amount: number | undefined | null, currency?: string, opts?: { compact?: boolean }) {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return "—";
  const d = currency ? DECIMALS[currency] ?? 2 : 2;
  if (opts?.compact && Math.abs(amount) >= 10000) {
    return `${currency ? currency + " " : ""}${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(amount)}`;
  }
  const n = new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(amount);
  return currency ? `${currency} ${n}` : n;
}

export function toBase(amount: number, currency: string, settings: Settings) {
  if (currency === settings.baseCurrency) return amount;
  const r = settings.fxRates[currency];
  return r ? amount * r : amount;
}

export function perYear(freq: Frequency, customDays?: number) {
  if (freq === "custom") return customDays && customDays > 0 ? 365 / customDays : 0;
  return FREQUENCIES.find((f) => f.value === freq)?.perYear ?? 12;
}

/** Monthly equivalent of an expense's expected amount, in its own currency. */
export function monthlyEquivalent(e: Pick<Expense, "expectedAmount" | "paymentFrequency" | "customIntervalDays">) {
  return ((e.expectedAmount || 0) * perYear(e.paymentFrequency, e.customIntervalDays)) / 12;
}

export function addInterval(iso: string, freq: Frequency, customDays?: number) {
  const d = parseISO(iso);
  switch (freq) {
    case "weekly":
      return format(addWeeks(d, 1), "yyyy-MM-dd");
    case "monthly":
      return format(addMonths(d, 1), "yyyy-MM-dd");
    case "quarterly":
      return format(addMonths(d, 3), "yyyy-MM-dd");
    case "semiannual":
      return format(addMonths(d, 6), "yyyy-MM-dd");
    case "annual":
      return format(addMonths(d, 12), "yyyy-MM-dd");
    case "custom":
      return format(addDays(d, Math.max(1, customDays || 30)), "yyyy-MM-dd");
  }
}

export function daysUntil(iso?: string) {
  if (!iso) return Infinity;
  return differenceInCalendarDays(parseISO(iso), new Date());
}

export const OPEN_STATUSES: PaymentStatus[] = ["scheduled", "awaiting_invoice", "pending", "prepared", "approved", "awaiting_confirmation"];
export const DONE_STATUSES: PaymentStatus[] = ["paid", "reconciled"];

export function isOpen(p: Payment) {
  return OPEN_STATUSES.includes(p.status);
}
export function isOverdue(p: Payment) {
  return isOpen(p) && daysUntil(p.dueDate) < 0;
}
export function payableAmount(p: Payment) {
  return p.amountToPay ?? p.invoiceAmount ?? p.expectedAmount;
}
/** Amount to show for a payment; "Varies" when no amount is known yet. */
export function fmtPayable(p: Payment) {
  const paidish = p.status === "paid" || p.status === "reconciled";
  const amt = paidish ? p.paidAmount ?? payableAmount(p) : payableAmount(p);
  return !amt && !paidish ? "Varies" : fmtMoney(amt, p.currency);
}
export function actualAmount(p: Payment) {
  return p.paidAmount ?? p.invoiceAmount ?? p.amountToPay ?? p.expectedAmount;
}

export function simpleStatus(p: Payment) {
  if (p.status === "cancelled") return "Cancelled";
  if (p.status === "paid" || p.status === "reconciled") return "Paid";
  return isOverdue(p) ? "Overdue" : "To pay";
}

export const label = {
  frequency: (v?: string) => FREQUENCIES.find((x) => x.value === v)?.label ?? v ?? "—",
  method: (v?: string) => PAYMENT_METHODS.find((x) => x.value === v)?.label ?? v ?? "—",
  payStatus: (v?: string) => PAYMENT_STATUSES.find((x) => x.value === v)?.label ?? v ?? "—",
  docType: (v?: string) => DOC_TYPES.find((x) => x.value === v)?.label ?? v ?? "—",
  role: (v?: string) => ROLES.find((x) => x.value === v)?.label ?? v ?? "—",
};

export type Tone = "green" | "orange" | "red" | "blue" | "grey";

export function toneForPayment(p: Payment, simple = false): Tone {
  if (isOverdue(p)) return "red";
  if (simple) return p.status === "paid" || p.status === "reconciled" ? "green" : p.status === "cancelled" ? "grey" : "blue";
  switch (p.status) {
    case "paid":
    case "reconciled":
      return "green";
    case "scheduled":
    case "prepared":
    case "approved":
      return "blue";
    case "cancelled":
      return "grey";
    default:
      return "orange";
  }
}
export function toneForExpense(s: string): Tone {
  return s === "active" ? "green" : "grey";
}

export function pctChange(current?: number, previous?: number) {
  if (current === undefined || previous === undefined || previous === 0) return undefined;
  return ((current - previous) / previous) * 100;
}

export function sum<T>(arr: T[], fn: (x: T) => number) {
  return arr.reduce((a, x) => a + (fn(x) || 0), 0);
}

export function groupBy<T>(arr: T[], fn: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of arr) {
    const k = fn(x);
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function basePath() {
  return process.env.NEXT_PUBLIC_BASE_PATH || "";
}

/** The schedule date a payment stands for, even after its own due date was changed. */
export const slotDate = (p: Payment) => p.scheduledFor ?? p.dueDate;
/** Fields to save when a payment's due date changes, keeping its place in the recurring schedule. */
export const dueDateChange = (p: Payment, dueDate: string): Partial<Payment> =>
  dueDate === p.dueDate ? {} : { dueDate, period: monthKey(dueDate), ...(p.adHoc ? {} : { scheduledFor: slotDate(p) }) };
/** When the next open payment of an expense is due; falls back to its schedule. */
export function nextDueDate(e: Expense, payments: Payment[]) {
  const open = payments.filter((p) => p.expenseId === e.id && isOpen(p)).map((p) => p.dueDate).sort();
  return open[0] ?? e.nextPaymentDate;
}

export const paidMonthOf = (p: Payment) => monthKey(p.paidDate || p.dueDate);
