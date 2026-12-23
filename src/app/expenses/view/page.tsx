"use client";
import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Copy, Pencil, Plus, Upload } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, Spinner, Stat, Table, Tabs, Td, Th, Textarea } from "@/components/ui";
import { DocumentList, DocumentUploadModal, ExpenseStatusBadge, PaymentStatusBadge } from "@/components/shared";
import PaymentDrawer from "@/components/PaymentDrawer";
import { SimpleBar, ChartCard } from "@/components/charts";
import { useFeedback } from "@/components/feedback";
import { createRecord, updateRecord } from "@/lib/actions";
import { outstanding } from "@/lib/credit";
import { expenseStats } from "@/lib/metrics";
import { actualAmount, fmtDate, fmtDateTime, fmtMoney, fmtMonth, label, monthKey, monthlyEquivalent, nextDueDate, todayISO } from "@/lib/utils";
import type { Payment } from "@/lib/types";

function Info({ label: l, value, hideEmpty }: { label: string; value?: React.ReactNode; hideEmpty?: boolean }) {
  if (hideEmpty && (value === undefined || value === null || value === "" || value === "—")) return null;
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{l}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-800">{value || value === 0 ? value : "—"}</dd>
    </div>
  );
}

function AdHocModal({ open, onClose, expenseId }: { open: boolean; onClose: () => void; expenseId: string }) {
  const { maps } = useData();
  const { run } = useFeedback();
  const e = maps.expense.get(expenseId)!;
  const [due, setDue] = useState(todayISO());
  const [bill, setBill] = useState("");
  const [amount, setAmount] = useState(String(e?.expectedAmount ?? ""));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  if (!e) return null;
  const save = async () => {
    setBusy(true);
    const p: Omit<Payment, "id"> = {
      expenseId: e.id,
      entityId: e.entityId,
      vendorId: e.vendorId,
      period: monthKey(due),
      dueDate: due,
      invoiceDate: bill || undefined,
      expectedAmount: Number(amount),
      currency: e.currency,
      paymentMethod: e.paymentMethod,
      paymentAccountId: e.paymentAccountId,
      status: e.automatic ? "scheduled" : e.invoiceRequired ? "awaiting_invoice" : "pending",
      notes: notes || undefined,
      adHoc: true,
    };
    const ok = await run(() => createRecord("payments", p as unknown as Record<string, unknown>, `${e.name}: one-off payment added (${fmtMoney(Number(amount), e.currency)})`, e.entityId), "Payment added");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add one-off payment"
      description="For extra charges outside the regular schedule (e.g. overage, setup fee)."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!Number(amount) || !due}>
            Add payment
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bill date (optional)">
          <Input type="date" value={bill} onChange={(x) => setBill(x.target.value)} />
        </Field>
        <Field label="Due date">
          <Input type="date" value={due} onChange={(x) => setDue(x.target.value)} />
        </Field>
        <Field label={`Amount (${e.currency})`} className="col-span-2">
          <Input type="number" step="0.001" value={amount} onChange={(x) => setAmount(x.target.value)} />
        </Field>
        <Field label="Notes" className="col-span-2">
          <Textarea value={notes} onChange={(x) => setNotes(x.target.value)} rows={2} />
        </Field>
      </div>
    </Modal>
  );
}

function CreditModal({ onClose, expenseId }: { onClose: () => void; expenseId: string }) {
  const { maps } = useData();
  const { run } = useFeedback();
  const e = maps.expense.get(expenseId)!;
  const [amount, setAmount] = useState(String(e.creditBalance ?? ""));
  const [busy, setBusy] = useState(false);
  const valid = amount !== "" && Number(amount) >= 0;
  const save = async () => {
    setBusy(true);
    const n = Math.round(Number(amount) * 1000) / 1000;
    const ok = await run(async () => {
      await updateRecord("expenses", e.id, { creditBalance: n }, `${e.name}: credit balance set to ${fmtMoney(n, e.currency)} (was ${fmtMoney(e.creditBalance ?? 0, e.currency)})`, e.entityId);
      return true;
    }, "Credit balance saved");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Account credit"
      description="The credit left on the latest statement. Bills you mark paid use it up first."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!valid}>
            Save credit
          </Button>
        </>
      }
    >
      <Field label={`Credit balance (${e.currency})`} hint="Enter 0 if there is no credit">
        <Input type="number" step="0.001" min={0} value={amount} onChange={(x) => setAmount(x.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function ViewInner() {
  const id = useSearchParams().get("id") || "";
  const { maps, payments, documents, activity, settings, loading } = useData();
  const { can } = useAuth();
  const [tab, setTab] = useState<"overview" | "payments" | "documents" | "activity">("overview");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [upload, setUpload] = useState(false);
  const [adhoc, setAdhoc] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const e = maps.expense.get(id);
  const simple = settings.simpleMode;

  const myPayments = useMemo(() => payments.filter((p) => p.expenseId === id).sort((a, b) => b.dueDate.localeCompare(a.dueDate)), [payments, id]);
  const myDocs = useMemo(() => documents.filter((d) => d.expenseId === id), [documents, id]);
  const myActivity = useMemo(() => activity.filter((a) => a.targetId === id || (a.targetType === "payments" && myPayments.some((p) => p.id === a.targetId))), [activity, id, myPayments]);
  const stats = e ? expenseStats(e, payments, settings) : null;
  const history = useMemo(
    () =>
      myPayments
        .filter((p) => p.status === "paid" || p.status === "reconciled")
        .slice(0, 12)
        .reverse()
        .map((p) => ({ name: fmtMonth(monthKey(p.paidDate || p.dueDate)), value: actualAmount(p) })),
    [myPayments],
  );

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  if (!e) return <Empty title="Expense not found" description="It may have been deleted, or it belongs to an entity you can't access." action={<Link href="/expenses/"><Button variant="outline">Back to register</Button></Link>} />;

  const ent = maps.entity.get(e.entityId);
  const v = maps.vendor.get(e.vendorId);
  const acct = e.paymentAccountId ? maps.account.get(e.paymentAccountId) : undefined;
  const fmt = (n?: number) => fmtMoney(n, e.currency);
  const owed = outstanding(e.id, payments);
  const credit = e.creditBalance ?? 0;

  return (
    <div>
      <Link href="/expenses/" className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> {simple ? "Recurring Expenses" : "Expense Register"}
      </Link>
      <PageHeader
        title={e.name}
        description={simple ? `${v?.name ?? ""} · ${ent?.name ?? ""}` : `${e.code} · ${v?.name ?? ""} · ${ent?.name ?? ""}`}
        actions={
          can("edit") && (
            <>
              <Button variant="outline" onClick={() => setUpload(true)}>
                <Upload className="h-4 w-4" /> Upload document
              </Button>
              {!simple && (
                <>
                  <Button variant="outline" onClick={() => setAdhoc(true)}>
                    <Plus className="h-4 w-4" /> One-off payment
                  </Button>
                  <Link href={`/expenses/edit/?dup=${e.id}`}>
                    <Button variant="outline">
                      <Copy className="h-4 w-4" /> Duplicate
                    </Button>
                  </Link>
                </>
              )}
              <Link href={`/expenses/edit/?id=${e.id}`}>
                <Button>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              </Link>
            </>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ExpenseStatusBadge e={e} />
        {!simple && <Badge tone="blue">{e.costType === "fixed" ? "Fixed" : "Variable"}</Badge>}
        <Badge tone="grey">{label.frequency(e.paymentFrequency)}</Badge>
        {!simple && <Badge tone={e.automatic ? "blue" : "grey"}>{e.automatic ? "Automatic" : "Manual"}</Badge>}
        {stats?.flagged && (
          <Badge tone="red">
            <AlertTriangle className="h-3 w-3" /> Spending above threshold
          </Badge>
        )}
      </div>

      {simple ? (
        <Card className="mb-4 grid grid-cols-2 gap-4 p-4 sm:grid-cols-5">
          <Stat label="Amount each time" value={e.expectedAmount ? fmt(e.expectedAmount) : "Varies"} sub={!e.expectedAmount && stats?.average !== undefined ? `average ${fmt(stats.average)}` : undefined} />
          <Stat label="Per month" value={e.expectedAmount ? fmt(monthlyEquivalent(e)) : "Varies"} />
          <Stat label="Next payment" value={e.status === "active" ? fmtDate(nextDueDate(e, payments)) : "—"} />
          <Stat label="Last paid" value={fmt(stats?.lastActual)} />
          <Stat label="Total paid" value={fmt(stats?.totalPaid)} sub={`${stats?.paidCount ?? 0} payment(s)`} />
        </Card>
      ) : (
      <Card className="mb-4 grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Expected / payment" value={fmt(e.expectedAmount)} />
        <Stat label="Monthly equivalent" value={fmt(monthlyEquivalent(e))} />
        <Stat label="Annualized" value={fmt(monthlyEquivalent(e) * 12)} />
        <Stat label="Previous actual" value={fmt(stats?.previousActual)} />
        <Stat
          label="Latest actual"
          value={fmt(stats?.lastActual)}
          sub={
            stats?.changePct !== undefined ? (
              <span className={stats.changePct > 0 ? "text-red-600" : "text-emerald-600"}>
                {stats.changePct > 0 ? "+" : ""}
                {stats.changePct.toFixed(1)}% vs previous
              </span>
            ) : undefined
          }
        />
        <Stat label="Average actual" value={fmt(stats?.average)} sub={`${stats?.paidCount ?? 0} payments`} />
        <Stat
          label="Variance vs expected"
          value={stats?.variancePct !== undefined ? `${stats.variancePct > 0 ? "+" : ""}${stats.variancePct.toFixed(1)}%` : "—"}
          sub={stats?.lastActual !== undefined ? fmt(stats.lastActual - e.expectedAmount) : undefined}
        />
      </Card>
      )}

      <Card className="mb-4 flex flex-wrap items-center gap-x-10 gap-y-3 p-4">
        <Stat
          label="Outstanding"
          value={owed.count === 0 ? "Nothing outstanding" : owed.amount ? fmt(owed.amount) : "Amount not entered"}
          sub={owed.count ? `${owed.count} unpaid bill(s)${owed.amount && owed.unknown ? `, ${owed.unknown} without an amount` : ""}` : undefined}
        />
        <Stat label="Credit balance" value={credit > 0 ? <span className="text-emerald-700">{fmt(credit)}</span> : "None"} sub={credit > 0 ? "Used first when you mark a bill paid" : undefined} />
        {can("edit") && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => setCreditOpen(true)}>
            {credit > 0 ? "Update credit" : "Add credit"}
          </Button>
        )}
      </Card>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "overview", label: "Overview" },
          { value: "payments", label: "Payment history", count: myPayments.length },
          { value: "documents", label: "Documents", count: myDocs.length },
          { value: "activity", label: "Activity", count: myActivity.length },
        ]}
      />

      {tab === "overview" && simple && (
        <Card>
          <CardHeader title="Details" />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 p-5 md:grid-cols-4">
            <Info label="Paid to" value={v && <Link className="text-brand-700 hover:underline" href={`/vendors/?id=${v.id}`}>{v.name}</Link>} />
            <Info label="Entity" value={ent?.name} />
            <Info label="Category" value={e.category} />
            <Info label="Payment method" value={label.method(e.paymentMethod)} />
            <Info label="How often" value={`${label.frequency(e.paymentFrequency)}${e.paymentFrequency === "custom" ? ` (${e.customIntervalDays} days)` : ""}`} />
            <Info label="Amount type" value={e.costType === "fixed" ? "Same every time" : "Changes"} />
            <Info label="Ends on" value={e.endDate ? fmtDate(e.endDate) : "Continues"} />
            <Info hideEmpty label="Renewal" value={e.renewalDate ? fmtDate(e.renewalDate) : undefined} />
            <Info hideEmpty label="Department" value={e.department} />
            <Info hideEmpty label="Responsible" value={e.responsible} />
            <Info hideEmpty label="Account / IBAN" value={e.bankAccountDetails} />
            <div className="col-span-2 md:col-span-4">
              <Info hideEmpty label="Notes" value={e.description} />
            </div>
          </dl>
        </Card>
      )}

      {tab === "overview" && !simple && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Details" />
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 p-5 md:grid-cols-3">
              <Info label="Expense ID" value={e.code} />
              <Info label="Vendor" value={v && <Link className="text-brand-700 hover:underline" href={`/vendors/?id=${v.id}`}>{v.name}</Link>} />
              <Info label="Legal entity" value={ent?.name} />
              <Info label="Category" value={`${e.category}${e.subcategory ? ` › ${e.subcategory}` : ""}`} />
              <Info label="Department" value={e.department} />
              <Info label="Cost center" value={e.costCenter} />
              <Info label="Responsible person" value={e.responsible} />
              <Info label="Billing frequency" value={label.frequency(e.billingFrequency)} />
              <Info label="Payment frequency" value={`${label.frequency(e.paymentFrequency)}${e.paymentFrequency === "custom" ? ` (${e.customIntervalDays} days)` : ""}`} />
              <Info label="Start date" value={fmtDate(e.startDate)} />
              <Info label="End date" value={e.endDate ? fmtDate(e.endDate) : "Open-ended"} />
              <Info label="Next invoice date" value={fmtDate(e.nextInvoiceDate)} />
              <Info label="Next payment date" value={fmtDate(e.nextPaymentDate)} />
              <Info label="Contract renewal" value={e.renewalDate ? `${fmtDate(e.renewalDate)}${e.autoRenewal ? " · auto-renews" : ""}` : e.autoRenewal ? "Auto-renews" : "—"} />
              <Info label="Notice period" value={e.noticePeriodDays ? `${e.noticePeriodDays} days` : undefined} />
              <Info label="Currency" value={e.currency} />
              <Info label="VAT treatment" value={e.vatTreatment.replace(/_/g, " ")} />
              {e.costType === "variable" && <Info label="Expected range" value={`${fmt(e.minAmount)} – ${fmt(e.maxAmount)}`} />}
              <Info label="Description" value={e.description} />
            </dl>
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader title="Payment arrangement" />
              <dl className="grid grid-cols-1 gap-3 p-5">
                <Info label="Method" value={label.method(e.paymentMethod)} />
                <Info label="Pay from" value={acct?.name} />
                <Info label="Invoice required" value={e.invoiceRequired ? "Yes" : "No"} />
                <Info label="Beneficiary" value={e.beneficiaryName || v?.beneficiaryName} />
                <Info label="Bank" value={e.bankName || v?.bankName} />
                <Info label="Account / IBAN" value={<span className="font-mono text-xs">{e.bankAccountDetails || v?.iban || v?.accountNumber}</span>} />
                {e.chequeDetails && <Info label="Cheque arrangement" value={e.chequeDetails} />}
                {e.paymentInstructions && <Info label="Instructions" value={<span className="whitespace-pre-wrap">{e.paymentInstructions}</span>} />}
              </dl>
            </Card>
            <ChartCard title="Actual amounts" subtitle="Last 12 confirmed payments" height={180}>
              <SimpleBar data={history} currency={e.currency} />
            </ChartCard>
          </div>
        </div>
      )}

      {tab === "payments" && (
        <Card>
          {myPayments.length === 0 ? (
            <Empty title="No payments yet" description="Payments are generated from the next payment date. Check back shortly after saving." />
          ) : (
            <Table>
              <thead>
                <tr>
                  {simple && <Th>Bill date</Th>}
                  <Th>Due date</Th>
                  <Th className="text-right">{simple ? "Amount" : "Expected"}</Th>
                  {!simple && <Th>Invoice</Th>}
                  {!simple && <Th className="text-right">Invoice amt</Th>}
                  <Th className="text-right">Paid</Th>
                  <Th>{simple ? "Payment date" : "Paid on"}</Th>
                  {!simple && <Th className="text-right">Variance</Th>}
                  {!simple && <Th>Reference</Th>}
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {myPayments.map((p) => {
                  const act = p.paidAmount !== undefined ? p.paidAmount + (p.creditUsed ?? 0) : p.invoiceAmount;
                  const varPct = act !== undefined && p.expectedAmount ? ((act - p.expectedAmount) / p.expectedAmount) * 100 : undefined;
                  return (
                    <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDrawer(p.id)}>
                      {simple && <Td className="whitespace-nowrap">{fmtDate(p.invoiceDate)}</Td>}
                      <Td className="whitespace-nowrap">
                        {fmtDate(p.dueDate)}
                        {p.adHoc && <span className="ml-1 text-[10px] text-slate-400">one-off</span>}
                      </Td>
                      <Td className="tabular text-right">{(simple && p.invoiceAmount) || p.expectedAmount ? fmt((simple && p.invoiceAmount) || p.expectedAmount) : "Varies"}</Td>
                      {!simple && <Td className="text-xs">{p.invoiceNumber || (p.invoiceDocId ? "attached" : "—")}</Td>}
                      {!simple && <Td className="tabular text-right">{fmt(p.invoiceAmount)}</Td>}
                      <Td className="tabular text-right font-medium">
                        {fmt(p.paidAmount)}
                        {!!p.creditUsed && <span className="block text-[11px] font-normal text-emerald-700">{fmt(p.creditUsed)} from credit</span>}
                      </Td>
                      <Td className="whitespace-nowrap text-xs">{fmtDate(p.paidDate)}</Td>
                      {!simple && <Td className={`tabular text-right text-xs ${varPct && Math.abs(varPct) > (e.varianceThresholdPct ?? settings.varianceThresholdPct) ? "font-semibold text-red-600" : "text-slate-500"}`}>
                        {varPct !== undefined ? `${varPct > 0 ? "+" : ""}${varPct.toFixed(1)}%` : "—"}
                      </Td>}
                      {!simple && <Td className="text-xs">{p.reference || p.chequeNumber || "—"}</Td>}
                      <Td>
                        <PaymentStatusBadge p={p} />
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "documents" && (
        <Card className="px-5 py-2">
          <DocumentList docs={myDocs} />
        </Card>
      )}

      {tab === "activity" && (
        <Card>
          {myActivity.length === 0 ? (
            <Empty title="No activity recorded" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {myActivity.map((a) => (
                <li key={a.id} className="flex gap-4 px-5 py-2.5 text-sm">
                  <span className="w-40 shrink-0 text-xs text-slate-500">{fmtDateTime(a.at)}</span>
                  <span className="w-32 shrink-0 truncate text-xs font-medium text-slate-700">{a.userName}</span>
                  <span className="text-slate-700">{a.summary}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {drawer && <PaymentDrawer paymentId={drawer} onClose={() => setDrawer(null)} />}
      <DocumentUploadModal open={upload} onClose={() => setUpload(false)} defaults={{ docType: "contract", entityId: e.entityId, expenseId: e.id, vendorId: e.vendorId }} />
      {creditOpen && <CreditModal onClose={() => setCreditOpen(false)} expenseId={e.id} />}
      {adhoc && <AdHocModal open={adhoc} onClose={() => setAdhoc(false)} expenseId={e.id} />}
    </div>
  );
}

export default function ExpenseViewPage() {
  return (
    <Suspense>
      <ViewInner />
    </Suspense>
  );
}
