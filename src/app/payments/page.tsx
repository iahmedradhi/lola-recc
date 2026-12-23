"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Printer, CheckCheck, Send } from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Button, Card, Empty, Input, PageHeader, Select, Spinner, Table, Tabs, Td, Th } from "@/components/ui";
import { PaymentStatusBadge } from "@/components/shared";
import PaymentDrawer, { type PaymentAction } from "@/components/PaymentDrawer";
import { useFeedback } from "@/components/feedback";
import { exportExcel } from "@/lib/excel";
import { getActor, updateRecord } from "@/lib/actions";
import { needsInvoice } from "@/lib/metrics";
import { basePath, cn, daysUntil, fmtDate, fmtMoney, groupBy, isOpen, isOverdue, label, nowISO, payableAmount, sum, todayISO, fmtPayable } from "@/lib/utils";
import type { Payment } from "@/lib/types";

type TabKey = "cancelled" | "topay" | "bank" | "cheque" | "auto" | "manual" | "confirm" | "invoices" | "overdue" | "completed";

const PRE_SEND = ["scheduled", "awaiting_invoice", "pending", "prepared", "approved"];

function PaymentsInner() {
  const params = useSearchParams();
  const { maps, settings, loading } = useData();
  const scoped = useScoped();
  const { can } = useAuth();
  const { run, confirm, toast } = useFeedback();
  const simple = settings.simpleMode;
  const [tab, setTab] = useState<TabKey>((params.get("tab") as TabKey) || (simple ? "topay" : "bank"));
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [horizon, setHorizon] = useState("60");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawer, setDrawer] = useState<string | null>(null);
  const [drawerAction, setDrawerAction] = useState<PaymentAction>(null);
  const openDrawer = (id: string, a: PaymentAction = null) => {
    setDrawerAction(a);
    setDrawer(id);
  };

  useEffect(() => {
    const f = params.get("focus");
    if (f) openDrawer(f);
    const t = params.get("tab") as TabKey | null;
    if (t) setTab(t);
  }, [params]);
  useEffect(() => setSelected(new Set()), [tab]);
  useEffect(() => {
    if (simple && !["topay", "overdue", "completed", "cancelled"].includes(tab)) setTab("topay");
    if (!simple && tab === "topay") setTab("bank");
  }, [simple]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const ps = scoped.payments;
    const within = (p: Payment) => horizon === "all" || daysUntil(p.dueDate) <= Number(horizon);
    return {
      topay: ps.filter((p) => isOpen(p) && within(p)),
      bank: ps.filter((p) => p.paymentMethod === "bank_transfer" && PRE_SEND.includes(p.status) && within(p)),
      cheque: ps.filter((p) => p.paymentMethod === "cheque" && PRE_SEND.includes(p.status) && within(p)),
      auto: ps.filter((p) => (p.paymentMethod === "card_auto" || p.paymentMethod === "direct_debit") && isOpen(p) && within(p)),
      manual: ps.filter((p) => (p.paymentMethod === "card_manual" || p.paymentMethod === "cash") && PRE_SEND.includes(p.status) && within(p)),
      confirm: ps.filter((p) => p.status === "awaiting_confirmation"),
      invoices: ps.filter((p) => isOpen(p) && needsInvoice(p, maps.expense.get(p.expenseId), horizon === "all" ? 99999 : Number(horizon))),
      overdue: ps.filter(isOverdue),
      cancelled: ps.filter((p) => p.status === "cancelled").sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
      completed: ps.filter((p) => p.status === "paid" || p.status === "reconciled").sort((a, b) => (b.paidDate || b.dueDate).localeCompare(a.paidDate || a.dueDate)),
    } as Record<TabKey, Payment[]>;
  }, [scoped.payments, maps.expense, horizon]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return groups[tab].filter((p) => {
      if (status && p.status !== status) return false;
      if (!s) return true;
      const e = maps.expense.get(p.expenseId);
      return `${e?.name} ${e?.code} ${maps.vendor.get(p.vendorId)?.name} ${p.invoiceNumber ?? ""} ${p.reference ?? ""}`.toLowerCase().includes(s);
    });
  }, [groups, tab, q, status, maps]);

  const sel = rows.filter((p) => selected.has(p.id));
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const totals = [...groupBy(rows, (p) => p.currency).entries()].map(([c, ps]) => fmtMoney(sum(ps, payableAmount), c)).join(" · ");

  const bulkPaid = async () => {
    const unknown = sel.filter((p) => isOpen(p) && !payableAmount(p));
    const hasCredit = (p: Payment) => (maps.expense.get(p.expenseId)?.creditBalance ?? 0) > 0;
    const inCredit = sel.filter((p) => isOpen(p) && payableAmount(p) > 0 && hasCredit(p));
    if (inCredit.length) toast(`${inCredit.length} payment(s) skipped because the account is in credit. Open each one to use the credit.`, "info");
    const eligible = sel.filter((p) => isOpen(p) && payableAmount(p) > 0 && !hasCredit(p));
    if (unknown.length) toast(`${unknown.length} payment(s) have no amount yet — open each one and enter the bill amount.`, "info");
    if (!eligible.length) return;
    if (!(await confirm({ title: `Mark ${eligible.length} payment(s) as paid today?`, message: `Each is recorded at its expected/invoice amount, paid ${todayISO()}. ` + [...groupBy(eligible, (p) => p.currency).entries()].map(([c, ps]) => fmtMoney(sum(ps, payableAmount), c)).join(" · "), confirmLabel: "Mark paid" }))) return;
    await run(async () => {
      for (const p of eligible) {
        const name = maps.expense.get(p.expenseId)?.name ?? "Payment";
        await updateRecord("payments", p.id, { status: "paid", paidAmount: payableAmount(p), paidDate: todayISO(), confirmedBy: getActor().name, confirmedAt: nowISO() }, `${name}: marked paid ${fmtMoney(payableAmount(p), p.currency)} (bulk)`, p.entityId, "payment");
      }
    }, `${eligible.length} payment(s) marked paid`);
    setSelected(new Set());
  };

  const bulkCancel = async () => {
    const eligible = sel.filter(isOpen);
    if (!eligible.length) return;
    if (!(await confirm({ title: `Cancel ${eligible.length} payment(s)?`, message: "They move to the Cancelled tab and can be restored from there.", confirmLabel: "Cancel payments", danger: true }))) return;
    await run(async () => {
      for (const p of eligible) {
        const name = maps.expense.get(p.expenseId)?.name ?? "Payment";
        await updateRecord("payments", p.id, { status: "cancelled" }, `${name}: payment due ${p.dueDate} cancelled (bulk)`, p.entityId, "payment");
      }
    }, `${eligible.length} payment(s) cancelled`);
    setSelected(new Set());
  };

  const bulk = async (kind: "approve" | "send") => {
    const eligible = sel.filter((p) => (kind === "approve" ? p.status === "prepared" : p.status === "approved" || (p.paymentMethod !== "bank_transfer" && p.paymentMethod !== "cheque" && ["pending", "prepared"].includes(p.status))));
    if (!eligible.length) return run(async () => { throw new Error(kind === "approve" ? "Select payments in Prepared status to approve." : "Select approved payments to mark as sent."); });
    if (!(await confirm({ title: kind === "approve" ? `Approve ${eligible.length} payment(s)?` : `Mark ${eligible.length} payment(s) as sent?`, message: [...groupBy(eligible, (p) => p.currency).entries()].map(([c, ps]) => fmtMoney(sum(ps, payableAmount), c)).join(" · ") }))) return;
    await run(async () => {
      for (const p of eligible) {
        const name = maps.expense.get(p.expenseId)?.name ?? "Payment";
        if (kind === "approve") await updateRecord("payments", p.id, { status: "approved", approvedBy: getActor().name, approvedAt: nowISO() }, `${name}: payment approved (bulk)`, p.entityId, "payment");
        else await updateRecord("payments", p.id, { status: "awaiting_confirmation" }, `${name}: sent to bank (bulk)`, p.entityId, "payment");
      }
    }, `${eligible.length} payment(s) updated`);
    setSelected(new Set());
  };

  const doExport = () => {
    const list = sel.length ? sel : rows;
    exportExcel(`RECC payments ${tab} ${todayISO()}`, [
      {
        name: "Payments",
        rows: list.map((p) => {
          const e = maps.expense.get(p.expenseId);
          const v = maps.vendor.get(p.vendorId);
          return {
            "Expense ID": e?.code,
            Expense: e?.name,
            Vendor: v?.name,
            Beneficiary: e?.beneficiaryName || v?.beneficiaryName || v?.name,
            Bank: e?.bankName || v?.bankName,
            "Account / IBAN": e?.bankAccountDetails || v?.iban || v?.accountNumber,
            SWIFT: v?.swift,
            Entity: maps.entity.get(p.entityId)?.name,
            "Pay from": p.paymentAccountId ? maps.account.get(p.paymentAccountId)?.name : "",
            Currency: p.currency,
            Expected: p.expectedAmount,
            "Invoice no.": p.invoiceNumber,
            "Invoice amount": p.invoiceAmount,
            "Amount to pay": payableAmount(p),
            "Bill date": p.invoiceDate,
            "Due date": p.dueDate,
            Method: label.method(p.paymentMethod),
            Responsible: e?.responsible,
            Status: label.payStatus(p.status),
            "Paid amount": p.paidAmount,
            "From credit": p.creditUsed,
            "Paid date": p.paidDate,
            Reference: p.reference || p.chequeNumber,
          };
        }),
      },
    ]);
  };

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  const showBank = tab === "bank" || tab === "cheque";
  const showMethod = !simple && (tab === "topay" || tab === "overdue" || tab === "completed");
  const tabs: { value: TabKey; label: string; count: number }[] = simple
    ? [
        { value: "topay", label: "To pay", count: groups.topay.length },
        { value: "overdue", label: "Overdue", count: groups.overdue.length },
        { value: "completed", label: "Paid", count: groups.completed.length },
        { value: "cancelled", label: "Cancelled", count: groups.cancelled.length },
      ]
    : [
    { value: "bank", label: "Bank transfers", count: groups.bank.length },
    { value: "cheque", label: "Cheques", count: groups.cheque.length },
    { value: "auto", label: "Automatic card deductions", count: groups.auto.length },
    { value: "manual", label: "Card & cash (manual)", count: groups.manual.length },
    { value: "confirm", label: "Awaiting confirmation", count: groups.confirm.length },
    { value: "invoices", label: "Awaiting invoices", count: groups.invoices.length },
    { value: "overdue", label: "Overdue", count: groups.overdue.length },
    { value: "completed", label: "Completed", count: groups.completed.length },
  ];

  return (
    <div>
      <PageHeader
        title="Payments"
        description={simple ? "Every scheduled payment. Mark each one as paid once it's done." : "Prepare, approve and confirm payments. Transfers, cheques and card payments are executed outside RECC, through your banks."}
        actions={
          <>
            <Button variant="outline" onClick={doExport}>
              <Download className="h-4 w-4" /> Export {sel.length ? `(${sel.length})` : ""}
            </Button>
            {!simple && <Button variant="outline" disabled={!sel.length} onClick={() => window.open(`${basePath()}/payments/print/?ids=${sel.map((p) => p.id).join(",")}`, "_blank")}>
              <Printer className="h-4 w-4" /> Print instructions {sel.length ? `(${sel.length})` : ""}
            </Button>}
          </>
        }
      />
      <Tabs className="mb-4" tabs={tabs} value={tab} onChange={setTab} />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <Input placeholder="Search expense, vendor, invoice, reference…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
          {!simple && <Select
            className="w-44"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            placeholder="All statuses"
            options={[...new Set(groups[tab].map((p) => p.status))].map((s) => ({ value: s, label: label.payStatus(s) }))}
          />}
          {!["confirm", "overdue", "completed", "cancelled"].includes(tab) && (
            <Select
              className="w-40"
              value={horizon}
              onChange={(e) => setHorizon(e.target.value)}
              options={[
                { value: "14", label: "Due in 14 days" },
                { value: "30", label: "Due in 30 days" },
                { value: "60", label: "Due in 60 days" },
                { value: "120", label: "Due in 120 days" },
                { value: "all", label: "All scheduled" },
              ]}
            />
          )}
          <span className="ml-auto text-xs text-slate-500">{rows.length} payment(s){totals ? ` · ${totals}` : ""}</span>
        </div>
        {sel.length > 0 && can("edit") && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-brand-50/50 px-3 py-2 text-sm">
            <span className="font-medium text-slate-700">{sel.length} selected</span>
            <Button size="sm" onClick={bulkPaid}>
              <CheckCheck className="h-3.5 w-3.5" /> Mark paid
            </Button>
            <Button size="sm" variant="outline" className="text-red-600" onClick={bulkCancel}>
              Cancel
            </Button>
            {!simple && can("approve") && (
              <Button size="sm" variant="outline" onClick={() => bulk("approve")}>
                <CheckCheck className="h-3.5 w-3.5" /> Approve
              </Button>
            )}
            {!simple && (
              <Button size="sm" variant="outline" onClick={() => bulk("send")}>
                <Send className="h-3.5 w-3.5" /> Mark sent to bank
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}
        {rows.length === 0 ? (
          <Empty title="Nothing here" description={tab === "overdue" ? "No overdue payments. 🎉" : "No payments match this view."} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th className="w-8">
                  <input type="checkbox" checked={sel.length === rows.length && rows.length > 0} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((p) => p.id)) : new Set())} />
                </Th>
                <Th>Expense / vendor</Th>
                {showBank && <Th>Beneficiary &amp; bank</Th>}
                {showMethod && <Th>Method</Th>}
                <Th>Entity</Th>
                <Th className="text-right">Amount</Th>
                {simple && <Th>Bill date</Th>}
                <Th>{simple ? "Due date" : "Due"}</Th>
                {!simple && <Th>Invoice</Th>}
                {tab === "completed" && <Th>{simple ? "Payment date" : "Paid on"}</Th>}
                {!simple && <Th>Responsible</Th>}
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const e = maps.expense.get(p.expenseId);
                const v = maps.vendor.get(p.vendorId);
                const d = daysUntil(p.dueDate);
                return (
                  <tr key={p.id} className={cn("hover:bg-slate-50/60", selected.has(p.id) && "bg-brand-50/40")}>
                    <Td>
                      <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                    </Td>
                    <Td className="max-w-[220px]">
                      <button className="block max-w-full truncate text-left font-medium text-slate-800 hover:text-brand-700" onClick={() => setDrawer(p.id)}>
                        {e?.name ?? "—"}
                      </button>
                      <span className="block truncate text-[11px] text-slate-500">{v?.name}</span>
                    </Td>
                    {showBank && (
                      <Td className="max-w-[220px] text-xs">
                        <span className="block truncate text-slate-700">{e?.beneficiaryName || v?.beneficiaryName || v?.name}</span>
                        <span className="block truncate text-slate-500">{e?.bankName || v?.bankName}</span>
                        <span className="block truncate font-mono text-[11px] text-slate-400">{e?.bankAccountDetails || v?.iban || v?.accountNumber}</span>
                      </Td>
                    )}
                    {showMethod && <Td className="whitespace-nowrap text-xs">{label.method(p.paymentMethod)}</Td>}
                    <Td>{maps.entity.get(p.entityId)?.shortCode}</Td>
                    <Td className="tabular whitespace-nowrap text-right font-medium">
                      {fmtPayable(p)}
                      {p.creditUsed ? <span className="block text-[11px] font-normal text-emerald-700">{fmtMoney(p.creditUsed, p.currency)} from credit</span> : isOpen(p) && (e?.creditBalance ?? 0) > 0 ? <span className="block text-[11px] font-normal text-emerald-700">account in credit</span> : null}
                    </Td>
                    {simple && <Td className="whitespace-nowrap text-xs">{fmtDate(p.invoiceDate)}</Td>}
                    <Td className="whitespace-nowrap text-xs">
                      {fmtDate(p.dueDate)}
                      {isOpen(p) && <span className={cn("block text-[11px]", d < 0 ? "text-red-600" : d <= 3 ? "text-amber-600" : "text-slate-400")}>{d < 0 ? `${-d}d overdue` : d === 0 ? "today" : `in ${d}d`}</span>}
                    </Td>
                    {!simple && <Td className="text-xs">{p.invoiceNumber ? `#${p.invoiceNumber}` : p.invoiceDocId ? "Attached" : e?.invoiceRequired ? <span className="text-amber-600">Missing</span> : "n/a"}</Td>}
                    {tab === "completed" && (
                      <Td className="whitespace-nowrap text-xs">
                        {fmtDate(p.paidDate)}
                        <span className="block text-[11px] text-slate-400">{p.reference || p.chequeNumber}</span>
                      </Td>
                    )}
                    {!simple && <Td className="text-xs">{e?.responsible || "—"}</Td>}
                    <Td>
                      <PaymentStatusBadge p={p} />
                    </Td>
                    <Td>
                      <span className="flex justify-end gap-1">
                        {can("edit") && isOpen(p) && (
                          <Button size="sm" onClick={() => openDrawer(p.id, "confirm")}>
                            Mark paid
                          </Button>
                        )}
                        {can("edit") && isOpen(p) && simple && (
                          <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => openDrawer(p.id, "cancel")}>
                            Cancel
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => openDrawer(p.id)}>
                          {simple ? "Open" : can("edit") && isOpen(p) ? "Process" : "View"}
                        </Button>
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {!simple && <p className="mt-3 text-[11px] text-slate-400">
        {simple ? "Simple mode: mark payments as paid when done. The full approval workflow can be switched on in Settings." : "Workflow: invoice received → prepared → approved (bank transfers & cheques, by finance manager/admin) → sent to bank → payment confirmed → reconciled."} Amounts in each payment&apos;s own currency; base {settings.baseCurrency}.
      </p>}
      {drawer && <PaymentDrawer paymentId={drawer} initialAction={drawerAction} onClose={() => setDrawer(null)} />}
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense>
      <PaymentsInner />
    </Suspense>
  );
}
