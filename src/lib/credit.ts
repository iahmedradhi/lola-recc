"use client";
import { deleteField, doc, runTransaction } from "firebase/firestore";
import { getActor, logActivity } from "./actions";
import { fb } from "./firebase";
import { daysUntil, fmtMoney, isOpen, nowISO, payableAmount, todayISO } from "./utils";
import type { Expense, Payment } from "./types";

/** Money is kept to 3 decimals (fils). */
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** How a bill splits between the account's credit and cash. */
export function splitWithCredit(bill: number, credit: number) {
  const fromCredit = r3(Math.max(0, Math.min(bill, credit)));
  return { fromCredit, cash: r3(bill - fromCredit), creditLeft: r3(credit - fromCredit) };
}

/** Open bills already issued or due. Later scheduled payments are not owed yet. */
export function outstanding(expenseId: string, payments: Payment[]) {
  const today = todayISO();
  const bills = payments.filter((p) => p.expenseId === expenseId && isOpen(p) && (daysUntil(p.dueDate) <= 0 || (!!p.invoiceDate && p.invoiceDate <= today) || p.invoiceAmount !== undefined));
  return { count: bills.length, amount: r3(bills.reduce((a, p) => a + payableAmount(p), 0)), unknown: bills.filter((p) => !payableAmount(p)).length };
}

/** Marks a bill paid, taking what it can from the account's credit. Both records change together or not at all. */
export async function payUsingCredit(p: Payment, e: Expense, bill: number, data: Record<string, unknown>) {
  const db = fb().db;
  const payRef = doc(db, "payments", p.id);
  const expRef = doc(db, "expenses", e.id);
  const res = await runTransaction(db, async (tx) => {
    const [ps, es] = [await tx.get(payRef), await tx.get(expRef)];
    if (!isOpen(ps.data() as Payment)) throw new Error("This bill was already paid or cancelled.");
    const split = splitWithCredit(bill, (es.data() as Expense).creditBalance ?? 0);
    const at = nowISO();
    tx.update(payRef, { ...data, status: "paid", invoiceAmount: bill, paidAmount: split.cash, creditUsed: split.fromCredit, confirmedBy: getActor().name, confirmedAt: at, updatedAt: at });
    tx.update(expRef, { creditBalance: split.creditLeft, updatedAt: at });
    return split;
  });
  await logActivity("payment", "payments", p.id, `${e.name}: paid ${fmtMoney(res.cash, p.currency)} and ${fmtMoney(res.fromCredit, p.currency)} from credit (credit left ${fmtMoney(res.creditLeft, p.currency)})`, p.entityId);
}

/** Reopens a bill that was paid from credit and gives the credit back. */
export async function undoCreditPayment(p: Payment, e: Expense) {
  const db = fb().db;
  const payRef = doc(db, "payments", p.id);
  const expRef = doc(db, "expenses", e.id);
  const back = await runTransaction(db, async (tx) => {
    const [ps, es] = [await tx.get(payRef), await tx.get(expRef)];
    const used = (ps.data() as Payment).creditUsed ?? 0;
    const at = nowISO();
    tx.update(payRef, { status: "pending", paidAmount: deleteField(), paidDate: deleteField(), creditUsed: deleteField(), confirmedAt: deleteField(), confirmedBy: deleteField(), updatedAt: at });
    tx.update(expRef, { creditBalance: r3(((es.data() as Expense).creditBalance ?? 0) + used), updatedAt: at });
    return used;
  });
  await logActivity("payment", "payments", p.id, `${e.name}: marked unpaid again, ${fmtMoney(back, p.currency)} returned to credit`, p.entityId);
}
