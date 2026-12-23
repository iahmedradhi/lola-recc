"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, Download, Eye, MoreHorizontal, Pause, Pencil, Play, Plus, Upload, XCircle, Archive, FileSpreadsheet } from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Button, Card, Checkbox, Empty, Input, Modal, PageHeader, Select, Spinner, Table, Td, Th } from "@/components/ui";
import { ExpenseStatusBadge } from "@/components/shared";
import { useFeedback } from "@/components/feedback";
import { EXPENSE_STATUSES, FREQUENCIES, PAYMENT_METHODS } from "@/lib/constants";
import { exportExcel, readExcel, type Row } from "@/lib/excel";
import { createRecord, nextExpenseCode, updateRecord } from "@/lib/actions";
import { expenseStats } from "@/lib/metrics";
import { cn, fmtDate, fmtMoney, label, monthlyEquivalent, nextDueDate, toBase, todayISO } from "@/lib/utils";
import type { Expense, Frequency, PaymentMethod } from "@/lib/types";

type SortKey = "code" | "name" | "vendor" | "entity" | "category" | "monthly" | "next" | "status";

function RowMenu({ e }: { e: Expense }) {
  const [open, setOpen] = useState(false);
  const { can } = useAuth();
  const { run, confirm } = useFeedback();
  const router = useRouter();
  const act = async (fn: () => Promise<void>, msg: string) => {
    setOpen(false);
    await run(fn, msg);
  };
  return (
    <div className="relative">
      <Button size="icon" variant="ghost" onClick={() => setOpen((o) => !o)} onBlur={() => setTimeout(() => setOpen(false), 150)}>
        <MoreHorizontal className="h-4 w-4" />
      </Button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-48 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          <button className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50" onMouseDown={() => router.push(`/expenses/view/?id=${e.id}`)}>
            <Eye className="h-3.5 w-3.5" /> View profile
          </button>
          {can("edit") && (
            <>
              <button className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50" onMouseDown={() => router.push(`/expenses/edit/?id=${e.id}`)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50" onMouseDown={() => router.push(`/expenses/edit/?dup=${e.id}`)}>
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              {e.status === "active" ? (
                <button className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50" onMouseDown={() => act(() => updateRecord("expenses", e.id, { status: "paused" }, `Paused ${e.name}`, e.entityId, "paused"), "Expense paused")}>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
              ) : e.status === "paused" ? (
                <button className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50" onMouseDown={() => act(() => updateRecord("expenses", e.id, { status: "active" }, `Resumed ${e.name}`, e.entityId, "resumed"), "Expense resumed")}>
                  <Play className="h-3.5 w-3.5" /> Resume
                </button>
              ) : null}
              {e.status !== "cancelled" && (
                <button
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-red-600 hover:bg-red-50"
                  onMouseDown={async () => {
                    setOpen(false);
                    if (await confirm({ title: `Cancel ${e.name}?`, message: "No new payments will be scheduled. Existing open payments stay until you cancel them.", confirmLabel: "Cancel subscription", danger: true }))
                      run(() => updateRecord("expenses", e.id, { status: "cancelled", endDate: e.endDate || todayISO() }, `Cancelled ${e.name}`, e.entityId, "cancelled"), "Subscription cancelled");
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel subscription
                </button>
              )}
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50"
                onMouseDown={() => act(() => updateRecord("expenses", e.id, { archived: !e.archived }, `${e.archived ? "Restored" : "Archived"} ${e.name}`, e.entityId, e.archived ? "restored" : "archived"), e.archived ? "Restored" : "Archived")}
              >
                <Archive className="h-3.5 w-3.5" /> {e.archived ? "Restore" : "Archive"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const TEMPLATE_COLS = [
  "Expense name",
  "Vendor",
  "Entity code",
  "Category",
  "Subcategory",
  "Department",
  "Cost center",
  "Responsible person",
  "Description",
  "Fixed or variable",
  "Expected amount",
  "Minimum amount",
  "Maximum amount",
  "Currency",
  "Billing frequency",
  "Payment frequency",
  "Start date",
  "Next payment date",
  "End date",
  "Contract renewal date",
  "Auto-renewal (Y/N)",
  "Notice period days",
  "Payment method",
  "Invoice required (Y/N)",
  "Beneficiary name",
  "Bank name",
  "Bank account / IBAN",
  "Payment instructions",
];

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { entities, vendors, settings } = useData();
  const { run, toast } = useFeedback();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (open) {
      setRows([]);
      setProgress(0);
    }
  }, [open]);

  const freq = (s: unknown): Frequency => {
    const v = String(s || "").toLowerCase();
    return (FREQUENCIES.find((f) => f.value === v || f.label.toLowerCase() === v)?.value as Frequency) || (v.startsWith("semi") ? "semiannual" : v.startsWith("year") ? "annual" : "monthly");
  };
  const method = (s: unknown): PaymentMethod => {
    const v = String(s || "").toLowerCase();
    if (v.includes("cheque") || v.includes("check")) return "cheque";
    if (v.includes("auto") || (v.includes("card") && !v.includes("manual"))) return "card_auto";
    if (v.includes("card")) return "card_manual";
    if (v.includes("debit")) return "direct_debit";
    if (v.includes("cash")) return "cash";
    return "bank_transfer";
  };
  const yes = (s: unknown) => /^(y|yes|true|1)$/i.test(String(s || "").trim());
  const dt = (s: unknown) => {
    const v = String(s || "").trim();
    if (!v) return undefined;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
  };

  const parsed = rows.map((r) => {
    const ent = entities.find((e) => e.shortCode.toLowerCase() === String(r["Entity code"] || "").toLowerCase().trim() || e.name.toLowerCase() === String(r["Entity code"] || "").toLowerCase().trim());
    const problems: string[] = [];
    if (!r["Expense name"]) problems.push("name missing");
    if (!ent) problems.push("unknown entity");
    if (!Number(r["Expected amount"])) problems.push("amount missing");
    if (!dt(r["Next payment date"])) problems.push("next payment date missing");
    return { r, ent, problems };
  });
  const valid = parsed.filter((p) => !p.problems.length);

  const doImport = async () => {
    setBusy(true);
    const vendorIds = new Map(vendors.map((v) => [v.name.toLowerCase(), v.id]));
    let done = 0;
    await run(async () => {
      for (const { r, ent } of valid) {
        const vName = String(r["Vendor"] || r["Expense name"]).trim();
        let vendorId = vendorIds.get(vName.toLowerCase());
        if (!vendorId) {
          vendorId = await createRecord("vendors", { name: vName, active: true, category: String(r["Category"] || "") || undefined }, `Created vendor ${vName} (import)`);
          vendorIds.set(vName.toLowerCase(), vendorId);
        }
        const m = method(r["Payment method"]);
        const pf = freq(r["Payment frequency"] || r["Billing frequency"]);
        const exp: Omit<Expense, "id"> = {
          code: await nextExpenseCode(),
          name: String(r["Expense name"]).trim(),
          vendorId,
          description: String(r["Description"] || "") || undefined,
          entityId: ent!.id,
          department: String(r["Department"] || "") || undefined,
          costCenter: String(r["Cost center"] || "") || undefined,
          category: String(r["Category"] || "Other"),
          subcategory: String(r["Subcategory"] || "") || undefined,
          responsible: String(r["Responsible person"] || "") || undefined,
          billingFrequency: freq(r["Billing frequency"] || r["Payment frequency"]),
          paymentFrequency: pf,
          startDate: dt(r["Start date"]) || dt(r["Next payment date"])!,
          endDate: dt(r["End date"]),
          nextPaymentDate: dt(r["Next payment date"])!,
          autoRenewal: yes(r["Auto-renewal (Y/N)"]),
          renewalDate: dt(r["Contract renewal date"]),
          noticePeriodDays: Number(r["Notice period days"]) || undefined,
          costType: String(r["Fixed or variable"] || "").toLowerCase().startsWith("v") ? "variable" : "fixed",
          expectedAmount: Number(r["Expected amount"]),
          minAmount: Number(r["Minimum amount"]) || undefined,
          maxAmount: Number(r["Maximum amount"]) || undefined,
          currency: String(r["Currency"] || ent!.currency).toUpperCase(),
          vatTreatment: "standard",
          paymentMethod: m,
          automatic: m === "card_auto" || m === "direct_debit",
          invoiceRequired: r["Invoice required (Y/N)"] === "" ? m !== "card_auto" : yes(r["Invoice required (Y/N)"]),
          beneficiaryName: String(r["Beneficiary name"] || "") || undefined,
          bankName: String(r["Bank name"] || "") || undefined,
          bankAccountDetails: String(r["Bank account / IBAN"] || "") || undefined,
          paymentInstructions: String(r["Payment instructions"] || "") || undefined,
          status: "active",
          archived: false,
        };
        await createRecord("expenses", exp as unknown as Record<string, unknown>, `Imported expense ${exp.code} ${exp.name}`, exp.entityId);
        done++;
        setProgress(Math.round((done / valid.length) * 100));
      }
    });
    setBusy(false);
    toast(`Imported ${done} expense(s). Payment schedules will be generated automatically.`);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Import expenses from Excel"
      description="Download the template, fill one row per recurring expense, then upload it here."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={doImport} loading={busy} disabled={!valid.length}>
            Import {valid.length || ""} expense(s)
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportExcel("RECC expense import template", [
                {
                  name: "Expenses",
                  rows: [
                    Object.fromEntries(
                      TEMPLATE_COLS.map((c) => [
                        c,
                        {
                          "Expense name": "Office rent – Seef",
                          Vendor: "ABC Real Estate",
                          "Entity code": entities[0]?.shortCode || "LOS-BH",
                          Category: "Rent & leases",
                          "Fixed or variable": "Fixed",
                          "Expected amount": 1200,
                          Currency: "BHD",
                          "Billing frequency": "Monthly",
                          "Payment frequency": "Monthly",
                          "Start date": "2026-01-01",
                          "Next payment date": "2027-01-01",
                          "Payment method": "Bank transfer",
                          "Invoice required (Y/N)": "Y",
                          "Auto-renewal (Y/N)": "Y",
                        }[c] ?? "",
                      ]),
                    ),
                  ],
                },
                { name: "Entity codes", rows: entities.map((e) => ({ "Entity code": e.shortCode, Entity: e.name, Currency: e.currency })) },
                { name: "Valid values", rows: settings.categories.map((c, i) => ({ Category: c, Frequency: FREQUENCIES[i]?.label ?? "", "Payment method": PAYMENT_METHODS[i]?.label ?? "" })) },
              ])
            }
          >
            <FileSpreadsheet className="h-4 w-4" /> Download template
          </Button>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setRows((await run(() => readExcel(f))) || []);
            }}
            className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium"
          />
        </div>
        {rows.length > 0 && (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <Table>
              <thead>
                <tr>
                  <Th>Expense</Th>
                  <Th>Entity</Th>
                  <Th className="text-right">Amount</Th>
                  <Th>Check</Th>
                </tr>
              </thead>
              <tbody>
                {parsed.map((p, i) => (
                  <tr key={i}>
                    <Td>{String(p.r["Expense name"] || "—")}</Td>
                    <Td>{p.ent?.shortCode || String(p.r["Entity code"] || "—")}</Td>
                    <Td className="text-right">{String(p.r["Expected amount"] || "")}</Td>
                    <Td className={p.problems.length ? "text-xs text-red-600" : "text-xs text-emerald-700"}>{p.problems.length ? p.problems.join(", ") : "Ready"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        {busy && (
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
    </Modal>
  );
}

function ExpensesInner() {
  const { settings, maps, loading, payments } = useData();
  const simple = settings.simpleMode;
  const scoped = useScoped();
  const { can } = useAuth();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [method, setMethod] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "code", dir: 1 });
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    if (params.get("import")) setImportOpen(true);
  }, [params]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = scoped.expenses.filter(
      (e) =>
        (showArchived || !e.archived) &&
        (!category || e.category === category) &&
        (!status || e.status === status) &&
        (!type || e.costType === type) &&
        (!method || e.paymentMethod === method) &&
        (!s || `${e.code} ${e.name} ${e.description ?? ""} ${maps.vendor.get(e.vendorId)?.name ?? ""} ${e.responsible ?? ""} ${e.department ?? ""}`.toLowerCase().includes(s)),
    );
    const val = (e: Expense): string | number => {
      switch (sort.key) {
        case "code":
          return e.code;
        case "name":
          return e.name.toLowerCase();
        case "vendor":
          return (maps.vendor.get(e.vendorId)?.name || "").toLowerCase();
        case "entity":
          return maps.entity.get(e.entityId)?.shortCode || "";
        case "category":
          return e.category;
        case "monthly":
          return toBase(monthlyEquivalent(e), e.currency, settings);
        case "next":
          return nextDueDate(e, payments) || "9999";
        case "status":
          return e.status;
      }
    };
    return [...list].sort((a, b) => (val(a) > val(b) ? sort.dir : val(a) < val(b) ? -sort.dir : 0));
  }, [scoped.expenses, q, category, status, type, method, showArchived, sort, maps, settings, payments]);

  const totalMonthly = rows.filter((e) => e.status === "active").reduce((a, e) => a + toBase(monthlyEquivalent(e), e.currency, settings), 0);

  const SortTh = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <Th className={cn("cursor-pointer select-none hover:text-slate-800", className)} onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : 1 }))}>
      <span className="inline-flex items-center gap-1">
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </span>
    </Th>
  );

  const doExport = () => {
    exportExcel(`RECC Expense Register ${todayISO()}`, [
      {
        name: "Expense register",
        rows: rows.map((e) => {
          const st = expenseStats(e, payments, settings);
          const ent = maps.entity.get(e.entityId);
          return {
            "Expense ID": e.code,
            "Expense name": e.name,
            Vendor: maps.vendor.get(e.vendorId)?.name,
            Entity: ent?.name,
            Department: e.department,
            "Cost center": e.costCenter,
            Category: e.category,
            Subcategory: e.subcategory,
            Responsible: e.responsible,
            "Billing frequency": label.frequency(e.billingFrequency),
            "Payment frequency": label.frequency(e.paymentFrequency),
            "Start date": e.startDate,
            "End date": e.endDate,
            "Next invoice date": e.nextInvoiceDate,
            "Next payment date": e.nextPaymentDate,
            "Auto-renewal": e.autoRenewal ? "Yes" : "No",
            "Renewal date": e.renewalDate,
            "Notice period (days)": e.noticePeriodDays,
            Type: e.costType,
            Currency: e.currency,
            "Expected amount": e.expectedAmount,
            "Credit balance": e.creditBalance,
            "Min amount": e.minAmount,
            "Max amount": e.maxAmount,
            "Monthly equivalent": Number(monthlyEquivalent(e).toFixed(3)),
            "Annualized commitment": Number((monthlyEquivalent(e) * 12).toFixed(3)),
            [`Monthly equivalent (${settings.baseCurrency})`]: Number(toBase(monthlyEquivalent(e), e.currency, settings).toFixed(3)),
            "Previous payment": st.previousActual,
            "Latest payment": st.lastActual,
            "Average actual": st.average !== undefined ? Number(st.average.toFixed(3)) : undefined,
            "VAT treatment": e.vatTreatment,
            "Payment method": label.method(e.paymentMethod),
            "Automatic/Manual": e.automatic ? "Automatic" : "Manual",
            "Payment account": e.paymentAccountId ? maps.account.get(e.paymentAccountId)?.name : "",
            Beneficiary: e.beneficiaryName,
            Bank: e.bankName,
            Status: e.status,
            Archived: e.archived ? "Yes" : "No",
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

  return (
    <div>
      <PageHeader
        title={simple ? "Recurring Expenses" : "Expense Register"}
        description={`${rows.length} expense(s) · about ${fmtMoney(totalMonthly, settings.baseCurrency)} per month`}
        actions={
          <>
            <Button variant="outline" onClick={doExport}>
              <Download className="h-4 w-4" /> Export Excel
            </Button>
            {can("edit") && (
              <>
                <Button variant="outline" onClick={() => setImportOpen(true)}>
                  <Upload className="h-4 w-4" /> Import
                </Button>
                <Link href="/expenses/edit/">
                  <Button>
                    <Plus className="h-4 w-4" /> Add expense
                  </Button>
                </Link>
              </>
            )}
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <Input placeholder="Search name, ID, vendor, person…" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
          <Select className="w-44" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={settings.categories.map((c) => ({ value: c, label: c }))} />
          <Select className="w-32" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={EXPENSE_STATUSES} />
          {!simple && (
            <>
              <Select className="w-32" value={type} onChange={(e) => setType(e.target.value)} placeholder="Fixed & variable" options={[{ value: "fixed", label: "Fixed" }, { value: "variable", label: "Variable" }]} />
              <Select className="w-48" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="All methods" options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))} />
            </>
          )}
          <Checkbox label="Show archived" checked={showArchived} onChange={setShowArchived} className="ml-1" />
        </div>
        {rows.length === 0 ? (
          <Empty title="No expenses match" description="Adjust the filters or add a new recurring expense." />
        ) : (
          <Table>
            <thead>
              <tr>
                {!simple && <SortTh k="code">ID</SortTh>}
                <SortTh k="name">Expense</SortTh>
                {!simple && <SortTh k="vendor">Vendor</SortTh>}
                <SortTh k="entity">Entity</SortTh>
                <SortTh k="category">Category</SortTh>
                <Th>Frequency</Th>
                <Th className="text-right">{simple ? "Amount" : "Expected"}</Th>
                {!simple && (
                  <SortTh k="monthly" className="text-right">
                    Monthly ({settings.baseCurrency})
                  </SortTh>
                )}
                <SortTh k="next">Next payment</SortTh>
                {!simple && <Th>Method</Th>}
                <SortTh k="status">Status</SortTh>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={cn("hover:bg-slate-50/60", e.archived && "opacity-60")}>
                  {!simple && <Td className="whitespace-nowrap font-mono text-xs text-slate-500">{e.code}</Td>}
                  <Td className="max-w-[220px]">
                    <Link href={`/expenses/view/?id=${e.id}`} className="block truncate font-medium text-slate-800 hover:text-brand-700">
                      {e.name}
                    </Link>
                    <span className="text-[11px] text-slate-400">{simple ? maps.vendor.get(e.vendorId)?.name : `${e.costType === "fixed" ? "Fixed" : "Variable"}${e.responsible ? ` · ${e.responsible}` : ""}`}</span>
                  </Td>
                  {!simple && <Td className="max-w-[160px] truncate">{maps.vendor.get(e.vendorId)?.name}</Td>}
                  <Td>{maps.entity.get(e.entityId)?.shortCode}</Td>
                  <Td className="max-w-[150px] truncate text-xs">{e.category}</Td>
                  <Td className="text-xs">{label.frequency(e.paymentFrequency)}</Td>
                  <Td className="tabular whitespace-nowrap text-right">
                    {e.expectedAmount ? fmtMoney(e.expectedAmount, e.currency) : "Varies"}
                    {(e.creditBalance ?? 0) > 0 && <span className="block text-[11px] text-emerald-700">{fmtMoney(e.creditBalance, e.currency)} in credit</span>}
                  </Td>
                  {!simple && <Td className="tabular whitespace-nowrap text-right text-slate-600">{fmtMoney(toBase(monthlyEquivalent(e), e.currency, settings), settings.baseCurrency)}</Td>}
                  <Td className="whitespace-nowrap text-xs">{e.status === "active" ? fmtDate(nextDueDate(e, payments)) : "—"}</Td>
                  {!simple && <Td className="whitespace-nowrap text-xs">{label.method(e.paymentMethod)}</Td>}
                  <Td>
                    <ExpenseStatusBadge e={e} />
                  </Td>
                  <Td>
                    <RowMenu e={e} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense>
      <ExpensesInner />
    </Suspense>
  );
}
