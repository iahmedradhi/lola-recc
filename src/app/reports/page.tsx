"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addDays, format, parseISO } from "date-fns";
import { Download, Printer } from "lucide-react";
import { useData, useScoped } from "@/lib/store";
import { Button, Card, CardHeader, Input, PageHeader, Spinner, Table, Td, Th } from "@/components/ui";
import { ChartCard, MultiBar } from "@/components/charts";
import { exportExcel, type Row } from "@/lib/excel";
import { expenseStats, last12Months } from "@/lib/metrics";
import { actualAmount, cn, daysUntil, fmtDate, fmtMoney, fmtMonth, groupBy, isOverdue, label, monthlyEquivalent, paidMonthOf, payableAmount, sum, toBase, todayISO } from "@/lib/utils";

type ReportKey = "commitments" | "history" | "monthly" | "variance" | "renewals" | "aging" | "vendors";
const REPORTS: { key: ReportKey; title: string; desc: string }[] = [
  { key: "commitments", title: "Recurring commitments", desc: "Active expenses with monthly and annual commitment" },
  { key: "history", title: "Payment history", desc: "Confirmed payments for a date range" },
  { key: "monthly", title: "Monthly summary by entity", desc: "Actual spend per entity, last 12 months" },
  { key: "variance", title: "Variable expense variance", desc: "Latest actual vs expected and previous" },
  { key: "renewals", title: "Contract renewals", desc: "Renewals and notice deadlines" },
  { key: "aging", title: "Outstanding & overdue", desc: "Open payments by age bucket" },
  { key: "vendors", title: "Vendor spend", desc: "Commitments and payments per vendor" },
];

function ReportsInner() {
  const params = useSearchParams();
  const { maps, settings, loading, entities, payments: allPayments } = useData();
  const scoped = useScoped();
  const [r, setR] = useState<ReportKey>("commitments");
  const [from, setFrom] = useState(format(addDays(new Date(), -90), "yyyy-MM-dd"));
  const [to, setTo] = useState(todayISO());
  useEffect(() => {
    const p = params.get("r") as ReportKey | null;
    if (p) setR(p);
  }, [params]);
  const base = settings.baseCurrency;
  const simple = settings.simpleMode;
  const reportList = simple
    ? REPORTS.filter((x) => x.key !== "variance").map((x) => (x.key === "commitments" ? { ...x, title: "Recurring expenses", desc: "What you pay regularly, per month and per year" } : x.key === "aging" ? { ...x, title: "Unpaid & overdue", desc: "Open payments, oldest first" } : x))
    : REPORTS;
  const b = (amt: number, ccy: string) => toBase(amt, ccy, settings);
  const ent = (id: string) => maps.entity.get(id)?.shortCode || "";
  const exp = scoped.expenses.filter((e) => !e.archived);
  const active = exp.filter((e) => e.status === "active");
  const paid = scoped.payments.filter((p) => p.status === "paid" || p.status === "reconciled");

  const report = useMemo((): { columns: string[]; rows: Row[]; money: string[]; totals?: Row; chart?: React.ReactNode } => {
    switch (r) {
      case "commitments": {
        const rows: Row[] = active.map((e) => ({
          ...(simple ? {} : { ID: e.code }),
          Expense: e.name,
          Vendor: maps.vendor.get(e.vendorId)?.name,
          Entity: ent(e.entityId),
          Category: e.category,
          ...(simple ? {} : { Type: e.costType }),
          Frequency: label.frequency(e.paymentFrequency),
          Currency: e.currency,
          "Per payment": e.expectedAmount,
          ...(simple ? {} : { Monthly: Number(monthlyEquivalent(e).toFixed(3)), Annual: Number((monthlyEquivalent(e) * 12).toFixed(3)) }),
          [`Monthly ${base}`]: Number(b(monthlyEquivalent(e), e.currency).toFixed(3)),
          [`Annual ${base}`]: Number(b(monthlyEquivalent(e) * 12, e.currency).toFixed(3)),
          ...(simple ? {} : { Method: label.method(e.paymentMethod) }),
        }));
        return {
          columns: Object.keys(rows[0] || { ID: 0 }),
          rows,
          money: ["Per payment", "Monthly", "Annual", `Monthly ${base}`, `Annual ${base}`],
          totals: { [`Monthly ${base}`]: sum(rows, (x) => Number(x[`Monthly ${base}`])), [`Annual ${base}`]: sum(rows, (x) => Number(x[`Annual ${base}`])) },
        };
      }
      case "history": {
        const rows: Row[] = paid
          .filter((p) => (p.paidDate || p.dueDate) >= from && (p.paidDate || p.dueDate) <= to)
          .sort((a, c) => (a.paidDate || "").localeCompare(c.paidDate || ""))
          .map((p) => {
            const e = maps.expense.get(p.expenseId);
            return {
              ...(simple ? { "Bill date": p.invoiceDate, "Due date": p.dueDate } : {}),
              "Paid date": p.paidDate,
              Expense: e?.name,
              Vendor: maps.vendor.get(p.vendorId)?.name,
              Entity: ent(p.entityId),
              Category: e?.category,
              ...(simple ? {} : { "Invoice no.": p.invoiceNumber, Method: label.method(p.paymentMethod), Reference: p.reference || p.chequeNumber }),
              Currency: p.currency,
              ...(simple ? {} : { Expected: p.expectedAmount }),
              Paid: actualAmount(p),
              [`Paid ${base}`]: Number(b(actualAmount(p), p.currency).toFixed(3)),
              ...(simple ? {} : { Status: label.payStatus(p.status) }),
            };
          });
        return { columns: Object.keys(rows[0] || { "Paid date": 0 }), rows, money: ["Expected", "Paid", `Paid ${base}`], totals: { [`Paid ${base}`]: sum(rows, (x) => Number(x[`Paid ${base}`])) } };
      }
      case "monthly": {
        const months = last12Months();
        const visibleEntities = entities.filter((e) => scoped.expenses.some((x) => x.entityId === e.id) || scoped.payments.some((x) => x.entityId === e.id));
        const byMonth = groupBy(paid, paidMonthOf);
        const rows = months.map((m) => {
          const row: Row = { Month: fmtMonth(m) };
          for (const en of visibleEntities) row[en.shortCode] = Number(sum((byMonth.get(m) || []).filter((p) => p.entityId === en.id), (p) => b(actualAmount(p), p.currency)).toFixed(3));
          row[`Total ${base}`] = Number(sum(byMonth.get(m) || [], (p) => b(actualAmount(p), p.currency)).toFixed(3));
          return row;
        });
        const cols = ["Month", ...visibleEntities.map((e) => e.shortCode), `Total ${base}`];
        const totals: Row = {};
        cols.slice(1).forEach((c) => (totals[c] = sum(rows, (x) => Number(x[c]))));
        return {
          columns: cols,
          rows,
          money: cols.slice(1),
          totals,
          chart: (
            <ChartCard title={`Actual spend by entity (${base})`} height={280} className="mb-4">
              <MultiBar data={rows.map((x) => ({ ...x, name: x.Month }))} keys={visibleEntities.map((e) => ({ key: e.shortCode, name: e.shortCode }))} currency={base} stacked />
            </ChartCard>
          ),
        };
      }
      case "variance": {
        const rows = exp
          .filter((e) => e.costType === "variable")
          .map((e) => {
            const s = expenseStats(e, allPayments, settings);
            return {
              Expense: e.name,
              Entity: ent(e.entityId),
              Currency: e.currency,
              Expected: e.expectedAmount,
              Min: e.minAmount,
              Max: e.maxAmount,
              Previous: s.previousActual,
              Latest: s.lastActual,
              Average: s.average !== undefined ? Number(s.average.toFixed(3)) : undefined,
              "Variance vs expected": s.lastActual !== undefined ? Number((s.lastActual - e.expectedAmount).toFixed(3)) : undefined,
              "Var %": s.variancePct !== undefined ? `${s.variancePct.toFixed(1)}%` : "",
              "Change vs previous %": s.changePct !== undefined ? `${s.changePct.toFixed(1)}%` : "",
              Flag: s.flagged ? "Above threshold" : "",
            };
          });
        return { columns: Object.keys(rows[0] || { Expense: 0 }), rows, money: ["Expected", "Min", "Max", "Previous", "Latest", "Average", "Variance vs expected"] };
      }
      case "renewals": {
        const rows = active
          .filter((e) => e.renewalDate || e.endDate)
          .sort((a, c) => (a.renewalDate || a.endDate || "").localeCompare(c.renewalDate || c.endDate || ""))
          .map((e) => {
            const d = e.renewalDate || e.endDate!;
            const notice = e.noticePeriodDays ? format(addDays(parseISO(d), -e.noticePeriodDays), "yyyy-MM-dd") : "";
            return {
              Expense: e.name,
              Vendor: maps.vendor.get(e.vendorId)?.name,
              Entity: ent(e.entityId),
              "Renewal / end": d,
              "Days left": daysUntil(d),
              "Auto-renew": e.autoRenewal ? "Yes" : "No",
              "Notice (days)": e.noticePeriodDays,
              "Give notice by": notice,
              Currency: e.currency,
              "Annual value": Number((monthlyEquivalent(e) * 12).toFixed(3)),
              Responsible: e.responsible,
            };
          });
        return { columns: Object.keys(rows[0] || { Expense: 0 }), rows, money: ["Annual value"] };
      }
      case "aging": {
        const open = scoped.payments.filter((p) => ["scheduled", "awaiting_invoice", "pending", "prepared", "approved", "awaiting_confirmation"].includes(p.status) && daysUntil(p.dueDate) <= 30);
        const bucket = (d: number) => (d >= 0 ? "Not yet due (≤30d)" : d >= -30 ? "1–30 days overdue" : d >= -60 ? "31–60 days overdue" : d >= -90 ? "61–90 days overdue" : "90+ days overdue");
        const rows: Row[] = open
          .sort((a, c) => a.dueDate.localeCompare(c.dueDate))
          .map((p) => ({
            "Due date": p.dueDate,
            Bucket: bucket(daysUntil(p.dueDate)),
            Expense: maps.expense.get(p.expenseId)?.name,
            Vendor: maps.vendor.get(p.vendorId)?.name,
            Entity: ent(p.entityId),
            Currency: p.currency,
            Amount: payableAmount(p),
            [`Amount ${base}`]: Number(b(payableAmount(p), p.currency).toFixed(3)),
            Status: simple ? (isOverdue(p) ? "Overdue" : "To pay") : label.payStatus(p.status),
            ...(simple ? {} : { Overdue: isOverdue(p) ? "Yes" : "" }),
          }));
        return { columns: Object.keys(rows[0] || { "Due date": 0 }), rows, money: ["Amount", `Amount ${base}`], totals: { [`Amount ${base}`]: sum(rows, (x) => Number(x[`Amount ${base}`])) } };
      }
      case "vendors": {
        const since = format(addDays(new Date(), -365), "yyyy-MM-dd");
        const rows = [...groupBy(exp, (e) => e.vendorId).entries()]
          .map(([vid, es]) => {
            const ps = paid.filter((p) => p.vendorId === vid && (p.paidDate || p.dueDate) >= since);
            return {
              Vendor: maps.vendor.get(vid)?.name,
              Category: maps.vendor.get(vid)?.category,
              "Active expenses": es.filter((e) => e.status === "active").length,
              [`Monthly ${base}`]: Number(sum(es.filter((e) => e.status === "active"), (e) => b(monthlyEquivalent(e), e.currency)).toFixed(3)),
              [`Annual ${base}`]: Number(sum(es.filter((e) => e.status === "active"), (e) => b(monthlyEquivalent(e) * 12, e.currency)).toFixed(3)),
              "Payments (12m)": ps.length,
              [`Paid 12m ${base}`]: Number(sum(ps, (p) => b(actualAmount(p), p.currency)).toFixed(3)),
            };
          })
          .sort((a, c) => Number(c[`Annual ${base}`]) - Number(a[`Annual ${base}`]));
        return { columns: Object.keys(rows[0] || { Vendor: 0 }), rows, money: [`Monthly ${base}`, `Annual ${base}`, `Paid 12m ${base}`], totals: { [`Annual ${base}`]: sum(rows, (x) => Number(x[`Annual ${base}`])), [`Paid 12m ${base}`]: sum(rows, (x) => Number(x[`Paid 12m ${base}`])) } };
      }
    }
  }, [r, active, exp, paid, scoped, maps, settings, from, to, entities, allPayments, simple]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  const meta = reportList.find((x) => x.key === r) || reportList[0];
  const fmtCell = (c: string, v: unknown) => {
    if (v === undefined || v === null || v === "") return "—";
    if (report.money.includes(c) && typeof v === "number") return fmtMoney(v, c.includes(base) ? base : undefined);
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v);
    return String(v);
  };

  return (
    <div>
      <PageHeader title={simple ? "Reports" : "Reports & Analytics"} description="Export any report to Excel or print it." />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <Card className="no-print h-fit p-2">
          {reportList.map((x) => (
            <button key={x.key} onClick={() => setR(x.key)} className={cn("block w-full rounded-lg px-3 py-2 text-left", r === x.key ? "bg-brand-50" : "hover:bg-slate-50")}>
              <span className={cn("block text-sm font-medium", r === x.key ? "text-brand-700" : "text-slate-800")}>{x.title}</span>
              <span className="block text-[11px] text-slate-500">{x.desc}</span>
            </button>
          ))}
        </Card>
        <div className="min-w-0">
          {report.chart}
          <Card>
            <CardHeader
              title={meta.title}
              subtitle={`${report.rows.length} row(s) · ${meta.desc}`}
              actions={
                <div className="no-print flex items-center gap-2">
                  {r === "history" && (
                    <>
                      <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" />
                      <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" />
                    </>
                  )}
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" /> Print
                  </Button>
                  <Button size="sm" onClick={() => exportExcel(`RECC ${meta.title} ${todayISO()}`, [{ name: meta.title, rows: report.totals ? [...report.rows, { [report.columns[0]]: "TOTAL", ...report.totals }] : report.rows }])}>
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </div>
              }
            />
            <Table>
              <thead>
                <tr>
                  {report.columns.map((c) => (
                    <Th key={c} className={report.money.includes(c) ? "text-right" : ""}>
                      {c}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50/60">
                    {report.columns.map((c) => (
                      <Td key={c} className={cn("whitespace-nowrap text-xs", report.money.includes(c) && "tabular text-right", c === "Flag" && row[c] && "font-semibold text-red-600")}>
                        {fmtCell(c, row[c])}
                      </Td>
                    ))}
                  </tr>
                ))}
                {report.rows.length === 0 && (
                  <tr>
                    <Td colSpan={report.columns.length} className="py-8 text-center text-slate-500">
                      No data for this report yet.
                    </Td>
                  </tr>
                )}
                {report.totals && report.rows.length > 0 && (
                  <tr className="bg-slate-50 font-semibold">
                    {report.columns.map((c, i) => (
                      <Td key={c} className={cn("whitespace-nowrap text-xs", report.money.includes(c) && "tabular text-right")}>
                        {i === 0 ? "Total" : report.totals![c] !== undefined ? fmtMoney(Number(report.totals![c]), c.includes(base) ? base : undefined) : ""}
                      </Td>
                    ))}
                  </tr>
                )}
              </tbody>
            </Table>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense>
      <ReportsInner />
    </Suspense>
  );
}
