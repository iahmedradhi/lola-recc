"use client";
import { deleteDoc, doc, runTransaction, updateDoc } from "firebase/firestore";
import { addMonths, format } from "date-fns";
import { fb } from "./firebase";
import { logActivity } from "./actions";
import { PAYMENT_METHODS } from "./constants";
import { addInterval, isOpen, monthKey, nowISO, slotDate } from "./utils";
import type { Expense, Payment, PaymentStatus, Settings } from "./types";

export const paymentIdFor = (expenseId: string, dueDate: string) => `${expenseId}_${dueDate}`;

function initialStatus(e: Expense): PaymentStatus {
  const auto = e.automatic || PAYMENT_METHODS.find((m) => m.value === e.paymentMethod)?.automatic;
  if (auto) return "scheduled";
  return e.invoiceRequired ? "awaiting_invoice" : "pending";
}

/** Due dates that should exist for an expense, from its next payment date up to the horizon. */
export function plannedDueDates(e: Expense, horizonISO: string, maxCount = 24) {
  const dates: string[] = [];
  if (!e.nextPaymentDate) return dates;
  let d = e.nextPaymentDate;
  let guard = 0;
  while (d <= horizonISO && guard < maxCount) {
    if (e.endDate && d > e.endDate) break;
    if (!e.startDate || d >= e.startDate) dates.push(d);
    d = addInterval(d, e.paymentFrequency, e.customIntervalDays);
    guard++;
  }
  return dates;
}

/**
 * Creates any missing payment obligations for active expenses.
 * Uses one transaction per expense so concurrent users never overwrite progress.
 */
export async function generateSchedule(expenses: Expense[], payments: Payment[], settings: Settings) {
  const db = fb().db;
  const horizon = format(addMonths(new Date(), settings.scheduleMonthsAhead || 3), "yyyy-MM-dd");
  // Clean up untouched payments left behind when an expense's next payment date was moved later.
  let removed = 0;
  for (const e of expenses) {
    if (e.status !== "active" || e.archived || !e.nextPaymentDate) continue;
    const orphans = payments.filter(
      (p) => p.expenseId === e.id && !p.adHoc && slotDate(p) < e.nextPaymentDate && untouched(p) && !p.scheduledFor,
    );
    for (const p of orphans) {
      try {
        await deleteDoc(doc(db, "payments", p.id));
      } catch {
        await updateDoc(doc(db, "payments", p.id), { status: "cancelled", notes: "Superseded by schedule change on the expense", updatedAt: nowISO() }).catch(() => undefined);
      }
      removed++;
    }
  }
  if (removed) await logActivity("cleaned", "payments", undefined, `Removed ${removed} payment(s) that no longer match their expense's schedule`);

  const existing = new Set(payments.map((p) => p.id));
  let created = 0;
  for (const e of expenses) {
    if (e.status !== "active" || e.archived) continue;
    const moved = new Set(payments.filter((p) => p.expenseId === e.id && p.scheduledFor).map(slotDate));
    const missing = plannedDueDates(e, horizon).filter((d) => !existing.has(paymentIdFor(e.id, d)) && !moved.has(d));
    if (!missing.length) continue;
    try {
      const n = await runTransaction(db, async (tx) => {
        const refs = missing.map((d) => doc(db, "payments", paymentIdFor(e.id, d)));
        const snaps = await Promise.all(refs.map((r) => tx.get(r)));
        let c = 0;
        snaps.forEach((s, i) => {
          if (s.exists()) return;
          const due = missing[i];
          const p: Omit<Payment, "id"> = {
            expenseId: e.id,
            entityId: e.entityId,
            vendorId: e.vendorId,
            period: monthKey(due),
            dueDate: due,
            expectedAmount: e.expectedAmount,
            currency: e.currency,
            paymentMethod: e.paymentMethod,
            paymentAccountId: e.paymentAccountId,
            status: initialStatus(e),
            createdAt: nowISO(),
          };
          tx.set(refs[i], JSON.parse(JSON.stringify(p)));
          c++;
        });
        return c;
      });
      created += n;
    } catch (err) {
      console.warn("schedule generation failed for", e.code, err);
    }
  }
  if (created) await logActivity("generated", "payments", undefined, `Generated ${created} scheduled payment(s)`);
  return created;
}

/** Keep the expense's next payment date pointed at its earliest open obligation. */
export async function syncNextPaymentDate(e: Expense, payments: Payment[], justClosedId?: string) {
  const open = payments
    .filter((p) => p.expenseId === e.id && !p.adHoc && p.id !== justClosedId && isOpen(p))
    .map(slotDate)
    .sort();
  let next: string | undefined = open[0];
  if (!next) {
    const latest = payments
      .filter((p) => p.expenseId === e.id && !p.adHoc)
      .map(slotDate)
      .sort()
      .pop();
    next = latest ? addInterval(latest, e.paymentFrequency, e.customIntervalDays) : e.nextPaymentDate;
  }
  if (next && next !== e.nextPaymentDate) {
    await updateDoc(doc(fb().db, "expenses", e.id), { nextPaymentDate: next, updatedAt: nowISO() });
  }
}

const UNTOUCHED: PaymentStatus[] = ["scheduled", "awaiting_invoice", "pending"];
const untouched = (p: Payment) => UNTOUCHED.includes(p.status) && !p.invoiceNumber && !p.invoiceDocId && !p.preparedAt && p.invoiceAmount === undefined && !p.invoiceDate;

/**
 * After an expense is edited, bring its not-yet-worked payments in line:
 * - schedule-defining change (dates, frequency, status) → cancel untouched future obligations so they regenerate
 * - amount / method / account change → update untouched obligations in place
 */
export async function applyExpenseChange(before: Expense, after: Expense, payments: Payment[]) {
  const db = fb().db;
  const mine = payments.filter((p) => p.expenseId === before.id && !p.adHoc && untouched(p));
  const scheduleChanged =
    before.nextPaymentDate !== after.nextPaymentDate ||
    before.paymentFrequency !== after.paymentFrequency ||
    before.customIntervalDays !== after.customIntervalDays ||
    before.endDate !== after.endDate ||
    before.startDate !== after.startDate ||
    (after.status !== "active" && before.status === "active") ||
    (after.archived && !before.archived);
  const today = format(new Date(), "yyyy-MM-dd");
  const stillActive = after.status === "active" && !after.archived;
  const planned = new Set(stillActive ? plannedDueDates(after, format(addMonths(new Date(), 36), "yyyy-MM-dd"), 400) : []);
  let changed = 0;
  for (const p of mine) {
    const from = stillActive ? (before.nextPaymentDate < after.nextPaymentDate ? before.nextPaymentDate : after.nextPaymentDate) : today;
    if (scheduleChanged && !p.scheduledFor && !planned.has(p.dueDate) && p.dueDate >= from) {
      // Remove obligations generated from the old schedule. Delete if allowed, otherwise cancel.
      try {
        await deleteDoc(doc(db, "payments", p.id));
      } catch {
        await updateDoc(doc(db, "payments", p.id), { status: "cancelled", notes: "Superseded by schedule change on the expense", updatedAt: nowISO() });
      }
      changed++;
    } else if (
      p.expectedAmount !== after.expectedAmount ||
      p.currency !== after.currency ||
      p.paymentMethod !== after.paymentMethod ||
      (p.paymentAccountId ?? null) !== (after.paymentAccountId ?? null) ||
      p.entityId !== after.entityId ||
      p.vendorId !== after.vendorId
    ) {
      await updateDoc(doc(db, "payments", p.id), {
        expectedAmount: after.expectedAmount,
        currency: after.currency,
        paymentMethod: after.paymentMethod,
        paymentAccountId: after.paymentAccountId ?? null,
        entityId: after.entityId,
        vendorId: after.vendorId,
        updatedAt: nowISO(),
      });
      changed++;
    }
  }
  if (changed) await logActivity("updated", "payments", before.id, `${after.name}: ${changed} scheduled payment(s) updated after expense change`, after.entityId);
  return changed;
}
