"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Repeat, Plus, BarChart3 } from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Button, Card, CardHeader, Empty, PageHeader } from "./ui";
import PaymentDrawer, { type PaymentAction } from "./PaymentDrawer";
import { cn, daysUntil, fmtDate, fmtMoney, fmtMonth, isOpen, isOverdue, monthlyEquivalent, paidMonthOf, payableAmount, actualAmount, sum, toBase } from "@/lib/utils";

function Big({ label, value, sub, tone, icon: Icon }: { label: string; value: string; sub: string; tone: "blue" | "green" | "red" | "grey"; icon: React.ElementType }) {
  const t = { blue: "text-blue-600 bg-blue-50", green: "text-emerald-600 bg-emerald-50", red: "text-red-600 bg-red-50", grey: "text-slate-500 bg-slate-100" }[tone];
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <span className={cn("rounded-lg p-1.5", t)}>
          <Icon className="h-4 w-4" />
        </span>
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
      <p className="tabular mt-3 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
    </Card>
  );
}

export default function SimpleDashboard({ onShowFull }: { onShowFull: () => void }) {
  const { settings, maps, period, entityFilter, expenses: allExpenses } = useData();
  const scoped = useScoped();
  const { can } = useAuth();
  const [drawer, setDrawer] = useState<{ id: string; action: PaymentAction } | null>(null);
  const ccy = settings.baseCurrency;
  const b = (a: number, c: string) => toBase(a, c, settings);

  const d = useMemo(() => {
    const ps = scoped.payments;
    const open = ps.filter(isOpen);
    const dueMonth = open.filter((p) => p.period === period);
    const paidMonth = ps.filter((p) => (p.status === "paid" || p.status === "reconciled") && paidMonthOf(p) === period);
    const overdue = open.filter(isOverdue);
    const active = scoped.expenses.filter((e) => e.status === "active" && !e.archived);
    const toPay = open
      .filter((p) => isOverdue(p) || p.period === period || daysUntil(p.dueDate) <= 14)
      .sort((a, c) => a.dueDate.localeCompare(c.dueDate));
    const recent = ps
      .filter((p) => p.status === "paid" || p.status === "reconciled")
      .sort((a, c) => (c.paidDate || "").localeCompare(a.paidDate || ""))
      .slice(0, 6);
    return {
      dueMonth,
      dueAmt: sum(dueMonth, (p) => b(payableAmount(p), p.currency)),
      paidMonth,
      paidAmt: sum(paidMonth, (p) => b(actualAmount(p), p.currency)),
      overdue,
      overdueAmt: sum(overdue, (p) => b(payableAmount(p), p.currency)),
      monthly: sum(active, (e) => b(monthlyEquivalent(e), e.currency)),
      activeCount: active.length,
      toPay,
      recent,
    };
  }, [scoped, period, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = (v: number) => fmtMoney(v, ccy);
  const scopeName = entityFilter === "all" ? "All entities" : maps.entity.get(entityFilter)?.name;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`${scopeName} · ${fmtMonth(period)} · totals in ${ccy}`}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={onShowFull}>
              <BarChart3 className="h-4 w-4" /> Full analytics
            </Button>
            {can("edit") && (
              <Link href="/expenses/edit/">
                <Button size="sm">
                  <Plus className="h-4 w-4" /> Add expense
                </Button>
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Big label={`Still to pay in ${fmtMonth(period)}`} value={m(d.dueAmt)} sub={`${d.dueMonth.length} payment(s) open`} tone="blue" icon={CalendarClock} />
        <Big label={`Paid in ${fmtMonth(period)}`} value={m(d.paidAmt)} sub={`${d.paidMonth.length} payment(s)`} tone="green" icon={CheckCircle2} />
        <Big label="Overdue" value={m(d.overdueAmt)} sub={d.overdue.length ? `${d.overdue.length} payment(s) past due` : "Nothing overdue"} tone={d.overdue.length ? "red" : "grey"} icon={AlertTriangle} />
        <Big label="Recurring cost per month" value={m(d.monthly)} sub={`${d.activeCount} active expense(s)`} tone="grey" icon={Repeat} />
      </div>

      {allExpenses.length === 0 ? (
        <Card className="mt-5">
          <Empty
            title="Add your recurring expenses to get started"
            description="Rent, software, internet, utilities… Enter each once with its amount, frequency and next payment date. Payments are then created automatically."
            action={
              can("edit") && (
                <div className="flex gap-2">
                  <Link href="/expenses/edit/">
                    <Button>Add expense</Button>
                  </Link>
                  <Link href="/expenses/?import=1">
                    <Button variant="outline">Import from Excel</Button>
                  </Link>
                </div>
              )
            }
          />
        </Card>
      ) : (
        <div className="mt-5 grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader
              title="To pay"
              subtitle="Overdue, this month, and the next 14 days"
              actions={
                <Link href="/payments/">
                  <Button size="sm" variant="ghost">
                    All payments →
                  </Button>
                </Link>
              }
            />
            {d.toPay.length === 0 ? (
              <Empty title="All caught up" description="Nothing to pay right now." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.toPay.map((p) => {
                  const e = maps.expense.get(p.expenseId);
                  const days = daysUntil(p.dueDate);
                  return (
                    <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", days < 0 ? "bg-red-500" : days <= 3 ? "bg-amber-500" : "bg-blue-500")} />
                      <button className="min-w-0 flex-1 text-left" onClick={() => setDrawer({ id: p.id, action: null })}>
                        <span className="block truncate text-sm font-medium text-slate-800">{e?.name}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {maps.vendor.get(p.vendorId)?.name} · {maps.entity.get(p.entityId)?.shortCode}
                        </span>
                      </button>
                      <span className="w-28 text-right text-xs">
                        <span className="block text-slate-700">{fmtDate(p.dueDate)}</span>
                        <span className={days < 0 ? "text-red-600" : days <= 3 ? "text-amber-600" : "text-slate-400"}>{days < 0 ? `${-days} days late` : days === 0 ? "today" : `in ${days} days`}</span>
                      </span>
                      <span className="tabular w-32 text-right text-sm font-semibold text-slate-900">{fmtMoney(payableAmount(p), p.currency)}</span>
                      {can("edit") && (
                        <Button size="sm" onClick={() => setDrawer({ id: p.id, action: "confirm" })}>
                          Mark paid
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Recently paid" />
            {d.recent.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">No payments marked as paid yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.recent.map((p) => (
                  <li key={p.id}>
                    <button className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50" onClick={() => setDrawer({ id: p.id, action: null })}>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-slate-800">{maps.expense.get(p.expenseId)?.name}</span>
                        <span className="block text-xs text-slate-500">{fmtDate(p.paidDate)}</span>
                      </span>
                      <span className="tabular text-sm text-slate-700">{fmtMoney(actualAmount(p), p.currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {drawer && <PaymentDrawer paymentId={drawer.id} initialAction={drawer.action} onClose={() => setDrawer(null)} />}
    </div>
  );
}
