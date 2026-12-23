"use client";
import React, { useEffect, useMemo, useState } from "react";
import { deleteField } from "firebase/firestore";
import Link from "next/link";
import { CheckCircle2, Circle, Printer, Upload, ExternalLink } from "lucide-react";
import { Button, Drawer, Field, Input, Select, Stat, Textarea } from "./ui";
import { DocumentList, DocumentUploadModal, PaymentStatusBadge } from "./shared";
import { useFeedback } from "./feedback";
import { useAuth, useData } from "@/lib/store";
import { getActor, updateRecord } from "@/lib/actions";
import { syncNextPaymentDate } from "@/lib/schedule";
import { payUsingCredit, splitWithCredit, undoCreditPayment } from "@/lib/credit";
import { PAYMENT_METHODS } from "@/lib/constants";
import { cn, fmtDate, fmtDateTime, fmtMoney, isOpen, label, nowISO, payableAmount, todayISO, fmtPayable, dueDateChange } from "@/lib/utils";
import type { Payment, PaymentStatus } from "@/lib/types";

export type PaymentAction = "invoice" | "prepare" | "approve" | "send" | "confirm" | "reconcile" | "cancel" | "edit" | "reopen" | null;

const needsApproval = (p: Payment) => p.paymentMethod === "bank_transfer" || p.paymentMethod === "cheque";
const isAutomatic = (p: Payment) => PAYMENT_METHODS.find((m) => m.value === p.paymentMethod)?.automatic ?? false;

export function availableActions(p: Payment, canApprove: boolean, simple = false): PaymentAction[] {
  const a: PaymentAction[] = [];
  if (!isOpen(p)) {
    if (p.status === "paid") a.push(simple ? "reopen" : "reconcile");
    return a;
  }
  if (simple) return ["confirm", "invoice", "edit", "cancel"];
  if (isAutomatic(p)) {
    a.push("confirm");
    if (!p.invoiceNumber) a.push("invoice");
    a.push("edit", "cancel");
    return a;
  }
  if (["scheduled", "awaiting_invoice", "pending"].includes(p.status)) a.push("invoice");
  if (["scheduled", "awaiting_invoice", "pending", "prepared"].includes(p.status)) a.push("prepare");
  if (p.status === "prepared" && needsApproval(p) && canApprove) a.push("approve");
  const ready = needsApproval(p) ? p.status === "approved" : ["pending", "prepared", "approved"].includes(p.status);
  if (ready) a.push("send");
  if (p.status === "awaiting_confirmation" || (!needsApproval(p) && ["pending", "prepared"].includes(p.status))) a.push("confirm");
  a.push("edit", "cancel");
  return a;
}

const ACTION_LABEL: Record<Exclude<PaymentAction, null>, string> = {
  invoice: "Record invoice",
  prepare: "Prepare payment",
  approve: "Approve",
  send: "Mark as sent to bank",
  confirm: "Mark as paid",
  reconcile: "Mark reconciled",
  cancel: "Cancel payment",
  edit: "Edit amount or date",
  reopen: "Undo paid",
};

function Timeline({ p, simple }: { p: Payment; simple?: boolean }) {
  const steps: { label: string; done: boolean; meta?: string }[] = simple
    ? [
        { label: "Invoice received", done: !!(p.invoiceNumber || p.invoiceDocId), meta: p.invoiceNumber ? `#${p.invoiceNumber}` : undefined },
        { label: "Paid", done: !!p.confirmedAt, meta: p.confirmedAt ? `${p.confirmedBy} · ${fmtDate(p.paidDate)}` : undefined },
      ]
    : isAutomatic(p)
    ? [
        { label: "Scheduled", done: true, meta: fmtDate(p.dueDate) },
        { label: "Deduction confirmed", done: !!p.confirmedAt, meta: p.confirmedAt ? `${p.confirmedBy} · ${fmtDateTime(p.confirmedAt)}` : undefined },
        { label: "Reconciled", done: p.status === "reconciled" },
      ]
    : [
        { label: "Invoice received", done: !!(p.invoiceNumber || p.invoiceDocId), meta: p.invoiceNumber ? `#${p.invoiceNumber}` : undefined },
        { label: "Prepared", done: !!p.preparedAt, meta: p.preparedAt ? `${p.preparedBy} · ${fmtDateTime(p.preparedAt)}` : undefined },
        ...(needsApproval(p) ? [{ label: "Approved", done: !!p.approvedAt, meta: p.approvedAt ? `${p.approvedBy} · ${fmtDateTime(p.approvedAt)}` : undefined }] : []),
        { label: "Paid", done: !!p.confirmedAt, meta: p.confirmedAt ? `${p.confirmedBy} · ${fmtDateTime(p.confirmedAt)}` : undefined },
        { label: "Reconciled", done: p.status === "reconciled" },
      ];
  return (
    <ol className="space-y-2">
      {steps.map((s) => (
        <li key={s.label} className="flex items-start gap-2">
          {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : <Circle className="mt-0.5 h-4 w-4 text-slate-300" />}
          <div>
            <p className={cn("text-sm", s.done ? "text-slate-800" : "text-slate-400")}>{s.label}</p>
            {s.meta && <p className="text-[11px] text-slate-500">{s.meta}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function PaymentDrawer({
  paymentId,
  onClose,
  initialAction = null,
}: {
  paymentId: string | null;
  onClose: () => void;
  initialAction?: PaymentAction;
}) {
  const { maps, accounts, documents, payments, settings } = useData();
  const { can } = useAuth();
  const { run } = useFeedback();
  const p = paymentId ? maps.payment.get(paymentId) : undefined;
  const e = p ? maps.expense.get(p.expenseId) : undefined;
  const v = p ? maps.vendor.get(p.vendorId) : undefined;
  const ent = p ? maps.entity.get(p.entityId) : undefined;
  const [action, setAction] = useState<PaymentAction>(initialAction);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [useCredit, setUseCredit] = useState(true);
  const [uploadFor, setUploadFor] = useState<null | "invoice" | "payment_proof" | "other">(null);

  useEffect(() => setAction(initialAction), [paymentId, initialAction]);
  useEffect(() => {
    if (!p) return;
    setUseCredit(true);
    setForm({
      invoiceNumber: p.invoiceNumber || "",
      invoiceDate: p.invoiceDate || (action === "invoice" ? todayISO() : ""),
      invoiceAmount: String(p.invoiceAmount ?? p.expectedAmount ?? ""),
      paymentAccountId: p.paymentAccountId || "",
      amountToPay: payableAmount(p) ? String(payableAmount(p)) : "",
      chequeNumber: p.chequeNumber || "",
      paidAmount: payableAmount(p) ? String(payableAmount(p)) : "",
      paidDate: (action !== "confirm" && p.paidDate) || todayISO(),
      reference: p.reference || "",
      dueDate: p.dueDate,
      expectedAmount: String(p.expectedAmount),
      notes: p.notes || "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id, action]);

  const docs = useMemo(() => documents.filter((d) => p && (d.paymentId === p.id || d.id === p.invoiceDocId || d.id === p.proofDocId)), [documents, p]);
  const entityAccounts = accounts.filter((a) => p && a.entityId === p.entityId && a.active);

  if (!p) return <Drawer open={!!paymentId} onClose={onClose} title="Payment not found">This payment no longer exists or you don&apos;t have access.</Drawer>;

  const actor = getActor().name;
  const f = (k: string) => form[k] ?? "";
  const set = (k: string) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((x) => ({ ...x, [k]: ev.target.value }));
  const num = (k: string) => (form[k] === "" || form[k] === undefined ? undefined : Number(form[k]));
  const title = e?.name ?? "Payment";
  const isPaid = p.status === "paid" || p.status === "reconciled";
  const billAndDueDates = () => ({ invoiceDate: (f("invoiceDate") || (p.invoiceDate ? deleteField() : undefined)) as string | undefined, ...dueDateChange(p, f("dueDate")) });

  const save = async (data: Partial<Payment>, summary: string, done: string, after?: () => Promise<void>) => {
    setBusy(true);
    const ok = await run(async () => {
      await updateRecord("payments", p.id, data as Record<string, unknown>, `${title}: ${summary}`, p.entityId, "payment");
      if (after) await after();
      return true;
    }, done);
    setBusy(false);
    if (ok) setAction(null);
  };

  const credit = e?.creditBalance ?? 0;
  const split = action === "confirm" && useCredit && credit > 0 ? splitWithCredit(num("paidAmount") ?? 0, credit) : null;
  const runCredit = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    const ok = await run(async () => {
      await fn();
      return true;
    }, done);
    setBusy(false);
    if (ok) setAction(null);
  };

  const submit = async () => {
    switch (action) {
      case "invoice":
        return save(
          {
            invoiceNumber: f("invoiceNumber") || undefined,
            invoiceDate: f("invoiceDate") || undefined,
            invoiceAmount: num("invoiceAmount"),
            status: (["scheduled", "awaiting_invoice"].includes(p.status) && !isAutomatic(p) ? "pending" : p.status) as PaymentStatus,
          },
          `invoice ${f("invoiceNumber")} recorded (${fmtMoney(num("invoiceAmount"), p.currency)})`,
          "Invoice recorded",
        );
      case "prepare":
        return save(
          { paymentAccountId: f("paymentAccountId") || undefined, amountToPay: num("amountToPay"), notes: f("notes") || undefined, status: "prepared", preparedBy: actor, preparedAt: nowISO() },
          `payment prepared for ${fmtMoney(num("amountToPay"), p.currency)}`,
          needsApproval(p) ? "Prepared — sent for approval" : "Payment prepared",
        );
      case "approve":
        return save({ status: "approved", approvedBy: actor, approvedAt: nowISO() }, "payment approved", "Payment approved");
      case "send":
        return save({ status: "awaiting_confirmation", chequeNumber: f("chequeNumber") || undefined }, p.paymentMethod === "cheque" ? `cheque ${f("chequeNumber")} issued` : "sent to bank", "Marked as awaiting confirmation");
      case "confirm":
        if (split && e)
          return runCredit(async () => {
            const { invoiceDate, ...dates } = billAndDueDates();
            await payUsingCredit(p, e, num("paidAmount")!, { ...dates, ...(invoiceDate === undefined ? {} : { invoiceDate }), paidDate: f("paidDate"), ...(f("reference") ? { reference: f("reference") } : {}) });
            await syncNextPaymentDate(e, payments, p.id);
          }, "Bill settled");
        return save(
          { ...billAndDueDates(), status: "paid", paidAmount: num("paidAmount"), paidDate: f("paidDate"), reference: f("reference") || undefined, confirmedBy: actor, confirmedAt: nowISO() },
          `paid ${fmtMoney(num("paidAmount"), p.currency)} on ${f("paidDate")}${f("reference") ? ` (ref ${f("reference")})` : ""}`,
          "Payment confirmed",
          async () => {
            if (e) await syncNextPaymentDate(e, payments, p.id);
          },
        );
      case "reopen":
        if (p.creditUsed && e)
          return runCredit(async () => {
            await undoCreditPayment(p, e);
            await syncNextPaymentDate(e, payments.map((x) => (x.id === p.id ? { ...x, status: "pending" as const } : x)));
          }, "Payment reopened, credit returned");
        return save({ status: "pending", paidAmount: deleteField(), paidDate: deleteField(), confirmedAt: deleteField(), confirmedBy: deleteField() } as unknown as Partial<Payment>, "marked unpaid again", "Payment reopened", async () => {
          if (e) await syncNextPaymentDate(e, payments.map((x) => (x.id === p.id ? { ...x, status: "pending" as const } : x)));
        });
      case "reconcile":
        return save({ status: "reconciled" }, "reconciled with bank statement", "Marked reconciled");
      case "cancel":
        return save({ status: "cancelled", notes: f("notes") || undefined }, `cancelled${f("notes") ? `: ${f("notes")}` : ""}`, "Payment cancelled", async () => {
          if (e) await syncNextPaymentDate(e, payments, p.id);
        });
      case "edit":
        if (isPaid)
          return save(
            { ...billAndDueDates(), paidDate: f("paidDate"), notes: f("notes") || undefined },
            `edited dates (bill ${f("invoiceDate") || "none"}, due ${f("dueDate")}, paid ${f("paidDate")})`,
            "Dates updated",
          );
        return save(
          { ...billAndDueDates(), expectedAmount: num("expectedAmount") ?? p.expectedAmount, notes: f("notes") || undefined },
          `edited due date/amount (${f("dueDate")}, ${f("expectedAmount")})`,
          "Payment updated",
        );
    }
  };

  const simple = settings.simpleMode;
  const billAndDueFields = (
    <>
      <Field label={simple ? "Bill date (optional)" : "Invoice date"}>
        <Input type="date" value={f("invoiceDate")} onChange={set("invoiceDate")} />
      </Field>
      <Field label="Due date" hint={f("invoiceDate") && f("dueDate") && f("dueDate") < f("invoiceDate") ? "This is before the bill date" : undefined}>
        <Input type="date" value={f("dueDate")} onChange={set("dueDate")} />
      </Field>
    </>
  );
  const actions = can("edit") ? availableActions(p, can("approve"), settings.simpleMode) : [];
  const account = p.paymentAccountId ? maps.account.get(p.paymentAccountId) : undefined;

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={title}
        description={
          <span className="flex items-center gap-2">
            {v?.name} · {ent?.shortCode} · Due {fmtDate(p.dueDate)} <PaymentStatusBadge p={p} />
          </span>
        }
        footer={
          action ? (
            <>
              <Button variant="outline" onClick={() => setAction(null)}>
                Back
              </Button>
              <Button onClick={submit} loading={busy} disabled={(action === "confirm" && !(Number(form.paidAmount) > 0)) || ((action === "confirm" || action === "edit") && (!f("dueDate") || !f("paidDate")))} variant={action === "cancel" ? "danger" : "primary"}>
                {simple && action === "cancel" ? "Cancel payment" : simple && action === "confirm" ? "Save as paid" : simple && action === "edit" ? "Save changes" : ACTION_LABEL[action]}
              </Button>
            </>
          ) : (
            <>
              {e && (
                <Link href={`/expenses/view/?id=${e.id}`}>
                  <Button variant="ghost">
                    <ExternalLink className="h-4 w-4" /> Open expense
                  </Button>
                </Link>
              )}
              {!simple && (
                <Link href={`/payments/print/?ids=${p.id}`} target="_blank">
                  <Button variant="outline">
                    <Printer className="h-4 w-4" /> Print instruction
                  </Button>
                </Link>
              )}
            </>
          )
        }
      >
        {!action && simple && (
          <div className="space-y-5">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-xs text-slate-500">{isOpen(p) ? "To pay" : label.payStatus(p.status)}</p>
              <p className="tabular mt-1 text-2xl font-semibold text-slate-900">{fmtPayable(p)}</p>
              <p className="mt-1 text-xs text-slate-500">
                {label.method(p.paymentMethod)}
                {p.invoiceNumber ? ` · Invoice #${p.invoiceNumber}` : ""}
                {p.reference ? ` · Ref ${p.reference}` : ""}
                {p.creditUsed ? ` · ${fmtMoney(p.creditUsed, p.currency)} from credit` : ""}
                {isOpen(p) && credit > 0 ? ` · ${fmtMoney(credit, p.currency)} credit available` : ""}
                {p.paidAmount !== undefined && !p.creditUsed && Math.abs(p.paidAmount - p.expectedAmount) > 0.001 ? ` · expected ${fmtMoney(p.expectedAmount, p.currency)}` : ""}
              </p>
              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 text-sm">
                {[
                  ["Bill date", fmtDate(p.invoiceDate)],
                  ["Due date", fmtDate(p.dueDate)],
                  ["Payment date", isPaid ? fmtDate(p.paidDate) : isOpen(p) ? "Not paid yet" : "—"],
                ].map(([k, val]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {can("edit") && (
              <div>
                {isOpen(p) ? (
                  <Button className="w-full" onClick={() => setAction("confirm")}>
                    Mark as paid
                  </Button>
                ) : (
                  <Button variant="outline" className="w-full" onClick={() => setAction("reopen")}>
                    {p.status === "cancelled" ? "Restore payment" : "Undo paid"}
                  </Button>
                )}
                <div className="mt-2 flex justify-center gap-4 text-xs">
                  <button className="text-brand-700 hover:underline" onClick={() => setUploadFor("invoice")}>
                    {p.invoiceDocId ? "Replace invoice" : "Attach invoice"}
                  </button>
                  {isPaid && (
                    <button className="text-brand-700 hover:underline" onClick={() => setAction("edit")}>
                      Change dates
                    </button>
                  )}
                  {isOpen(p) && (
                    <>
                      <button className="text-brand-700 hover:underline" onClick={() => setAction("edit")}>
                        Change amount or dates
                      </button>
                      <button className="text-red-600 hover:underline" onClick={() => setAction("cancel")}>
                        Cancel payment
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            {docs.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Attachments</p>
                <DocumentList docs={docs} compact />
              </div>
            )}
            {p.notes && <p className="whitespace-pre-wrap text-sm text-slate-600">{p.notes}</p>}
          </div>
        )}

        {!action && !simple && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
              <Stat label="Expected" value={fmtMoney(p.expectedAmount, p.currency)} />
              <Stat label="Invoice" value={p.invoiceAmount !== undefined ? fmtMoney(p.invoiceAmount, p.currency) : "—"} sub={p.invoiceNumber ? `#${p.invoiceNumber}` : undefined} />
              <Stat label={p.paidAmount !== undefined ? "Paid" : "To pay"} value={fmtMoney(p.paidAmount ?? payableAmount(p), p.currency)} sub={p.creditUsed ? `${fmtMoney(p.creditUsed, p.currency)} from credit` : p.paidDate ? fmtDate(p.paidDate) : undefined} />
              <Stat label="Method" value={label.method(p.paymentMethod)} />
              <Stat label="Pay from" value={account ? account.name : "—"} />
              <Stat label="Reference" value={p.reference || p.chequeNumber || "—"} />
            </div>

            {actions.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Next steps</p>
                <div className="flex flex-wrap gap-2">
                  {actions.map((a, i) => (
                    <Button key={a} size="sm" variant={i === 0 ? "primary" : a === "cancel" ? "ghost" : "outline"} onClick={() => setAction(a)}>
                      {ACTION_LABEL[a!]}
                    </Button>
                  ))}
                </div>
                {p.status === "prepared" && needsApproval(p) && !can("approve") && <p className="mt-2 text-xs text-amber-700">Waiting for a finance manager or administrator to approve.</p>}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Progress</p>
                <Timeline p={p} simple={settings.simpleMode} />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Beneficiary</p>
                <div className="space-y-1 text-sm text-slate-700">
                  <p>{e?.beneficiaryName || v?.beneficiaryName || v?.name || "—"}</p>
                  <p className="text-xs text-slate-500">{e?.bankName || v?.bankName}</p>
                  <p className="break-all font-mono text-xs text-slate-600">{e?.bankAccountDetails || v?.iban || v?.accountNumber}</p>
                  {v?.swift && <p className="text-xs text-slate-500">SWIFT {v.swift}</p>}
                  {e?.paymentInstructions && <p className="mt-2 whitespace-pre-wrap rounded-md bg-amber-50 p-2 text-xs text-amber-900">{e.paymentInstructions}</p>}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Documents</p>
                {can("edit") && (
                  <Button size="sm" variant="ghost" onClick={() => setUploadFor("other")}>
                    <Upload className="h-3.5 w-3.5" /> Attach
                  </Button>
                )}
              </div>
              <DocumentList docs={docs} compact />
            </div>
            {p.notes && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</p>
                <p className="whitespace-pre-wrap text-sm text-slate-700">{p.notes}</p>
              </div>
            )}
          </div>
        )}

        {action === "invoice" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invoice number">
              <Input value={f("invoiceNumber")} onChange={set("invoiceNumber")} autoFocus />
            </Field>
            <Field label="Invoice date">
              <Input type="date" value={f("invoiceDate")} onChange={set("invoiceDate")} />
            </Field>
            <Field label={`Invoice amount (${p.currency})`} hint={`Expected ${fmtMoney(p.expectedAmount, p.currency)}`}>
              <Input type="number" step="0.001" value={f("invoiceAmount")} onChange={set("invoiceAmount")} />
            </Field>
            <div className="flex items-end">
              <Button variant="outline" className="w-full" onClick={() => setUploadFor("invoice")}>
                <Upload className="h-4 w-4" /> {p.invoiceDocId ? "Replace invoice file" : "Attach invoice file"}
              </Button>
            </div>
            {p.invoiceDocId && <p className="col-span-2 text-xs text-emerald-700">Invoice file attached ✓</p>}
          </div>
        )}

        {action === "prepare" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pay from account" className="col-span-2" hint={entityAccounts.length ? undefined : "No payment accounts for this entity yet — add one under Payment Accounts."}>
              <Select value={f("paymentAccountId")} onChange={set("paymentAccountId")} placeholder="Select account" options={entityAccounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} />
            </Field>
            <Field label={`Amount to pay (${p.currency})`}>
              <Input type="number" step="0.001" value={f("amountToPay")} onChange={set("amountToPay")} />
            </Field>
            <Field label="Method">
              <Input value={label.method(p.paymentMethod)} disabled />
            </Field>
            <Field label="Notes for approver / bank" className="col-span-2">
              <Textarea value={f("notes")} onChange={set("notes")} rows={3} />
            </Field>
            {needsApproval(p) && <p className="col-span-2 text-xs text-slate-500">After preparing, a finance manager or administrator approves it before it is sent to the bank.</p>}
          </div>
        )}

        {action === "approve" && (
          <div className="space-y-2 text-sm text-slate-700">
            <p>
              Approve payment of <b>{fmtMoney(payableAmount(p), p.currency)}</b> to <b>{e?.beneficiaryName || v?.beneficiaryName || v?.name}</b>
              {account ? ` from ${account.name}` : ""}?
            </p>
            {p.invoiceAmount !== undefined && Math.abs(p.invoiceAmount - payableAmount(p)) > 0.001 && (
              <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">Amount differs from invoice ({fmtMoney(p.invoiceAmount, p.currency)}).</p>
            )}
            {!p.invoiceNumber && !p.invoiceDocId && e?.invoiceRequired && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">No invoice has been recorded yet.</p>}
          </div>
        )}

        {action === "send" && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Use this once the transfer has been submitted in online banking or the cheque has been handed over.</p>
            {p.paymentMethod === "cheque" && (
              <Field label="Cheque number">
                <Input value={f("chequeNumber")} onChange={set("chequeNumber")} />
              </Field>
            )}
          </div>
        )}

        {action === "confirm" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`${split ? "Bill amount" : "Amount paid"} (${p.currency})`} hint={!p.expectedAmount ? "Enter the actual bill amount" : undefined}>
              <Input type="number" step="0.001" value={f("paidAmount")} onChange={set("paidAmount")} autoFocus />
            </Field>
            <Field label="Payment date">
              <Input type="date" value={f("paidDate")} onChange={set("paidDate")} />
            </Field>
            {credit > 0 && (
              <div className="col-span-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={useCredit} onChange={(ev) => setUseCredit(ev.target.checked)} />
                  Use account credit ({fmtMoney(credit, p.currency)} available)
                </label>
                {split && (num("paidAmount") ?? 0) > 0 && (
                  <p className="mt-1 text-xs">
                    {fmtMoney(split.fromCredit, p.currency)} from credit, {fmtMoney(split.cash, p.currency)} paid by you. Credit left: {fmtMoney(split.creditLeft, p.currency)}.
                  </p>
                )}
              </div>
            )}
            {billAndDueFields}
            <Field label={simple ? "Reference (optional)" : "Bank reference / transaction ID"} className="col-span-2">
              <Input value={f("reference")} onChange={set("reference")} />
            </Field>
            <div className="col-span-2">
              <Button variant="outline" onClick={() => setUploadFor("payment_proof")}>
                <Upload className="h-4 w-4" /> {p.proofDocId ? "Replace receipt" : simple ? "Attach receipt (optional)" : "Attach payment proof"}
              </Button>
              {p.proofDocId && <span className="ml-2 text-xs text-emerald-700">Proof attached ✓</span>}
            </div>
          </div>
        )}

        {action === "reopen" && <p className="text-sm text-slate-600">{p.status === "cancelled" ? "This puts the cancelled payment back on the to-pay list." : `This puts the payment back to unpaid and removes the paid amount and date.${p.creditUsed ? ` ${fmtMoney(p.creditUsed, p.currency)} goes back to the account credit.` : ""}`}</p>}

        {action === "reconcile" && <p className="text-sm text-slate-600">Confirm this payment has been matched to the bank or card statement.</p>}

        {action === "cancel" && (
          <Field label="Reason (optional)">
            <Textarea value={f("notes")} onChange={set("notes")} rows={3} placeholder="e.g. Not billed this month, paid with another invoice" />
          </Field>
        )}

        {action === "edit" && (
          <div className="grid grid-cols-2 gap-3">
            {billAndDueFields}
            {isPaid ? (
              <Field label="Payment date">
                <Input type="date" value={f("paidDate")} onChange={set("paidDate")} />
              </Field>
            ) : (
              <Field label={simple ? `Amount (${p.currency})` : `Expected amount (${p.currency})`}>
                <Input type="number" step="0.001" value={f("expectedAmount")} onChange={set("expectedAmount")} />
              </Field>
            )}
            <Field label="Notes" className="col-span-2">
              <Textarea value={f("notes")} onChange={set("notes")} rows={3} />
            </Field>
          </div>
        )}
      </Drawer>

      <DocumentUploadModal
        open={!!uploadFor}
        onClose={() => setUploadFor(null)}
        title={uploadFor === "invoice" ? "Attach invoice" : uploadFor === "payment_proof" ? "Attach payment proof" : "Attach document"}
        defaults={{ docType: uploadFor === "invoice" ? "invoice" : uploadFor === "payment_proof" ? "payment_proof" : "other", entityId: p.entityId, expenseId: p.expenseId, paymentId: p.id, vendorId: p.vendorId }}
        onDone={async (docId) => {
          if (uploadFor === "invoice") {
            await run(() =>
              updateRecord(
                "payments",
                p.id,
                { invoiceDocId: docId, status: ["scheduled", "awaiting_invoice"].includes(p.status) && !isAutomatic(p) ? "pending" : p.status },
                `${title}: invoice file attached`,
                p.entityId,
                "payment",
              ),
            );
          } else if (uploadFor === "payment_proof") {
            await run(() => updateRecord("payments", p.id, { proofDocId: docId }, `${title}: payment proof attached`, p.entityId, "payment"));
          }
        }}
      />
    </>
  );
}
