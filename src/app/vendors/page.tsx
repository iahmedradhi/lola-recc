"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Pencil, Plus } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Badge, Button, Card, Drawer, Empty, Input, PageHeader, Spinner, Stat, Table, Td, Th } from "@/components/ui";
import { ExpenseStatusBadge, VendorFormModal } from "@/components/shared";
import { exportExcel } from "@/lib/excel";
import { actualAmount, fmtDate, fmtMoney, monthlyEquivalent, sum, toBase, todayISO } from "@/lib/utils";
import type { Vendor } from "@/lib/types";

function VendorsInner() {
  const { vendors, expenses, payments, maps, settings, loading } = useData();
  const simple = settings.simpleMode;
  const { can } = useAuth();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Vendor | null | "new">(null);
  const [view, setView] = useState<string | null>(null);
  useEffect(() => {
    const id = params.get("id");
    if (id) setView(id);
  }, [params]);

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; monthly: number; paid12: number }>();
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    for (const v of vendors) m.set(v.id, { count: 0, monthly: 0, paid12: 0 });
    for (const e of expenses) {
      const s = m.get(e.vendorId);
      if (!s || e.archived) continue;
      s.count++;
      if (e.status === "active") s.monthly += toBase(monthlyEquivalent(e), e.currency, settings);
    }
    for (const p of payments) {
      const s = m.get(p.vendorId);
      if (s && (p.status === "paid" || p.status === "reconciled") && (p.paidDate || p.dueDate) >= since) s.paid12 += toBase(actualAmount(p), p.currency, settings);
    }
    return m;
  }, [vendors, expenses, payments, settings]);

  const rows = vendors.filter((v) => !q || `${v.name} ${v.category ?? ""} ${v.contactName ?? ""} ${v.email ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const vv = view ? maps.vendor.get(view) : undefined;
  const vExpenses = vv ? expenses.filter((e) => e.vendorId === vv.id) : [];
  const vPayments = vv ? payments.filter((p) => p.vendorId === vv.id && (p.status === "paid" || p.status === "reconciled")).sort((a, b) => (b.paidDate || "").localeCompare(a.paidDate || "")) : [];

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  return (
    <div>
      <PageHeader
        title="Vendors"
        description={`${vendors.length} vendor(s)`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                exportExcel(`RECC vendors ${todayISO()}`, [
                  {
                    name: "Vendors",
                    rows: rows.map((v) => ({
                      Vendor: v.name,
                      Category: v.category,
                      Contact: v.contactName,
                      Email: v.email,
                      Phone: v.phone,
                      Country: v.country,
                      Currency: v.defaultCurrency,
                      "VAT no.": v.vatNumber,
                      Beneficiary: v.beneficiaryName,
                      Bank: v.bankName,
                      IBAN: v.iban,
                      "Account no.": v.accountNumber,
                      SWIFT: v.swift,
                      "Active expenses": stats.get(v.id)?.count,
                      [`Monthly commitment (${settings.baseCurrency})`]: Number((stats.get(v.id)?.monthly ?? 0).toFixed(3)),
                      [`Paid last 12 months (${settings.baseCurrency})`]: Number((stats.get(v.id)?.paid12 ?? 0).toFixed(3)),
                      Active: v.active ? "Yes" : "No",
                    })),
                  },
                ])
              }
            >
              <Download className="h-4 w-4" /> Export
            </Button>
            {can("edit") && (
              <Button onClick={() => setEdit("new")}>
                <Plus className="h-4 w-4" /> Add vendor
              </Button>
            )}
          </>
        }
      />
      <Card>
        <div className="border-b border-slate-100 p-3">
          <Input placeholder="Search vendors…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
        </div>
        {rows.length === 0 ? (
          <Empty title="No vendors yet" description="Vendors are the suppliers you pay. Add them here or while creating an expense." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Vendor</Th>
                <Th>Category</Th>
                <Th>Contact</Th>
                {!simple && <Th>Bank</Th>}
                <Th className="text-right">Expenses</Th>
                <Th className="text-right">Per month ({settings.baseCurrency})</Th>
                <Th className="text-right">Paid last 12 months</Th>
                {!simple && <Th>Status</Th>}
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const s = stats.get(v.id);
                return (
                  <tr key={v.id} className="cursor-pointer hover:bg-slate-50/60" onClick={() => setView(v.id)}>
                    <Td className="font-medium text-slate-800">{v.name}</Td>
                    <Td className="text-xs">{v.category || "—"}</Td>
                    <Td className="text-xs">
                      {v.contactName}
                      <span className="block text-slate-400">{v.email}</span>
                    </Td>
                    {!simple && <Td className="text-xs">{v.bankName || "—"}</Td>}
                    <Td className="text-right">{s?.count ?? 0}</Td>
                    <Td className="tabular text-right">{fmtMoney(s?.monthly ?? 0, settings.baseCurrency)}</Td>
                    <Td className="tabular text-right">{fmtMoney(s?.paid12 ?? 0, settings.baseCurrency)}</Td>
                    {!simple && (
                      <Td>
                        <Badge tone={v.active ? "green" : "grey"}>{v.active ? "Active" : "Inactive"}</Badge>
                      </Td>
                    )}
                    <Td>
                      {can("edit") && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setEdit(v);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <VendorFormModal open={edit !== null} vendor={edit === "new" ? null : edit} onClose={() => setEdit(null)} />
      {vv && (
        <Drawer
          open
          onClose={() => setView(null)}
          title={vv.name}
          description={vv.category}
          footer={
            can("edit") && (
              <Button variant="outline" onClick={() => setEdit(vv)}>
                <Pencil className="h-4 w-4" /> Edit vendor
              </Button>
            )
          }
        >
          <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4">
            <Stat label="Contact" value={vv.contactName || "—"} sub={[vv.email, vv.phone].filter(Boolean).join(" · ")} />
            <Stat label="VAT no." value={vv.vatNumber || "—"} />
            <Stat label="Beneficiary" value={vv.beneficiaryName || "—"} />
            <Stat label="Bank" value={vv.bankName || "—"} sub={vv.swift ? `SWIFT ${vv.swift}` : undefined} />
            <div className="col-span-2">
              <Stat label="IBAN / account" value={<span className="break-all font-mono text-xs">{vv.iban || vv.accountNumber || "—"}</span>} />
            </div>
          </div>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Recurring expenses</p>
          {vExpenses.length === 0 ? (
            <p className="text-sm text-slate-500">None.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {vExpenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2">
                  <Link href={`/expenses/view/?id=${e.id}`} className="text-sm text-brand-700 hover:underline">
                    {e.name} <span className="text-xs text-slate-400">· {maps.entity.get(e.entityId)?.shortCode}</span>
                  </Link>
                  <span className="flex items-center gap-2 text-xs">
                    {fmtMoney(e.expectedAmount, e.currency)} <ExpenseStatusBadge e={e} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent payments · total {fmtMoney(sum(vPayments, (p) => toBase(actualAmount(p), p.currency, settings)), settings.baseCurrency)}</p>
          <ul className="divide-y divide-slate-100">
            {vPayments.slice(0, 20).map((p) => (
              <li key={p.id} className="flex justify-between py-1.5 text-sm">
                <span className="text-slate-600">
                  {fmtDate(p.paidDate)} · {maps.expense.get(p.expenseId)?.name}
                </span>
                <span className="tabular">{fmtMoney(actualAmount(p), p.currency)}</span>
              </li>
            ))}
          </ul>
        </Drawer>
      )}
    </div>
  );
}

export default function VendorsPage() {
  return (
    <Suspense>
      <VendorsInner />
    </Suspense>
  );
}
