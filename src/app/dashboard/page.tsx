"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { addDays, format } from "date-fns";
import {
  CalendarClock,
  CalendarRange,
  CircleDollarSign,
  Clock,
  CreditCard,
  FileWarning,
  Hand,
  AlertTriangle,
  Repeat,
  TrendingUp,
  Upload,
  Wallet,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Badge, Button, Card, CardHeader, Empty, PageHeader, Select, Spinner, Table, Td, Th, Input } from "@/components/ui";
import { ChartCard, Donut, MultiBar, SimpleBar, TrendLines } from "@/components/charts";
import { PaymentStatusBadge } from "@/components/shared";
import PaymentDrawer, { type PaymentAction } from "@/components/PaymentDrawer";
import { useFeedback } from "@/components/feedback";
import SimpleDashboard from "@/components/SimpleDashboard";
import { CURRENCIES, PAYMENT_METHODS, PAYMENT_STATUSES } from "@/lib/constants";
import { buildAlerts, expenseStats, last12Months, needsInvoice, paidMonth } from "@/lib/metrics";
import { actualAmount, cn, daysUntil, fmtDate, fmtMoney, fmtMonth, groupBy, isOpen, isOverdue, label, monthlyEquivalent, payableAmount, sum, toBase, todayISO } from "@/lib/utils";
import type { Expense, Payment } from "@/lib/types";

function Kpi({ label: l, value, sub, icon: Icon, tone = "blue", href }: { label: string; value: string; sub?: string; icon: React.ElementType; tone?: "blue" | "green" | "orange" | "red" | "grey"; href?: string }) {
  const toneCls = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-emerald-50 text-emerald-600",
    orange: "bg-amber-50 text-amber-600",
    red: "bg-red-50 text-red-600",
    grey: "bg-slate-100 text-slate-500",
  }[tone];
  const inner = (
    <Card className={cn("h-full p-4 transition-shadow", href && "hover:shadow-md")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">{l}</p>
        <span className={cn("rounded-lg p-1.5", toneCls)}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="tabular mt-2 text-xl font-semibold tracking-tight text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Card>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export default function DashboardPage() {
  const data = useData();
  const scoped = useScoped();
  const { can } = useAuth();
  const { run, toast } = useFeedback();
  const { settings, maps, period, loading } = data;
  const [currency, setCurrency] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [basis, setBasis] = useState<"commitment" | "actual">("commitment");
  const [drawer, setDrawer] = useState<{ id: string; action: PaymentAction } | null>(null);
  const [full, setFull] = useState(false);

  const dispCcy = currency || settings.baseCurrency;
  const conv = (amt: number, ccy: string) => (currency ? amt : toBase(amt, ccy, settings));

  const expOk = (e: Expense | undefined) =>
    !!e && (!category || e.category === category) && (!method || e.paymentMethod === method) && (!currency || e.currency === currency);

  const expenses = useMemo(() => scoped.expenses.filter((e) => !e.archived && expOk(e)), [scoped.expenses, category, method, currency]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = expenses.filter((e) => e.status === "active");
  const payments = useMemo(
    () => scoped.payments.filter((p) => expOk(maps.expense.get(p.expenseId)) && (!status || p.status === status)),
    [scoped.payments, maps.expense, category, method, currency, status], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const inRange = (p: Payment) => {
    const d = p.paidDate || p.dueDate;
    if (from || to) return (!from || d >= from) && (!to || d <= to);
    return paidMonth(p) === period;
  };
  const isPaid = (p: Payment) => p.status === "paid" || p.status === "reconciled";

  const k = useMemo(() => {
    const today = todayISO();
    const upTo = format(addDays(new Date(), settings.upcomingDays), "yyyy-MM-dd");
    const renewTo = format(addDays(new Date(), settings.renewalAlertDays), "yyyy-MM-dd");
    const monthly = sum(active, (e) => conv(monthlyEquivalent(e), e.currency));
    const auto = active.filter((e) => e.automatic);
    const manual = active.filter((e) => !e.automatic);
    const actual = payments.filter((p) => isPaid(p) && inRange(p));
    const upcoming = payments.filter((p) => isOpen(p) && p.dueDate >= today && p.dueDate <= upTo);
    const processing = payments.filter((p) => ["pending", "prepared", "approved", "awaiting_confirmation"].includes(p.status));
    const overdue = payments.filter(isOverdue);
    const missing = payments.filter((p) => isOpen(p) && needsInvoice(p, maps.expense.get(p.expenseId), settings.upcomingDays));
    const renewals = active.filter((e) => e.renewalDate && e.renewalDate >= today && e.renewalDate <= renewTo);
    return {
      monthly,
      annual: monthly * 12,
      actual: sum(actual, (p) => conv(actualAmount(p), p.currency)),
      actualCount: actual.length,
      upcoming,
      upcomingAmt: sum(upcoming, (p) => conv(payableAmount(p), p.currency)),
      processing,
      processingAmt: sum(processing, (p) => conv(payableAmount(p), p.currency)),
      overdue,
      overdueAmt: sum(overdue, (p) => conv(payableAmount(p), p.currency)),
      autoAmt: sum(auto, (e) => conv(monthlyEquivalent(e), e.currency)),
      autoCount: auto.length,
      manualAmt: sum(manual, (e) => conv(monthlyEquivalent(e), e.currency)),
      manualCount: manual.length,
      missing,
      renewals,
    };
  }, [active, payments, settings, period, from, to, currency, maps.expense]); // eslint-disable-line react-hooks/exhaustive-deps

  const charts = useMemo(() => {
    const months = last12Months(period);
    const paid = payments.filter(isPaid);
    const byMonth = groupBy(paid, paidMonth);
    const dueByMonth = groupBy(
      payments.filter((p) => p.status !== "cancelled"),
      (p) => p.period,
    );
    const monthly = months.map((m) => ({ name: fmtMonth(m), value: sum(byMonth.get(m) || [], (p) => conv(actualAmount(p), p.currency)) }));
    const expVsAct = months.map((m) => ({
      name: fmtMonth(m),
      expected: sum(dueByMonth.get(m) || [], (p) => conv(p.expectedAmount, p.currency)),
      actual: sum(byMonth.get(m) || [], (p) => conv(actualAmount(p), p.currency)),
    }));

    const periodPaid = paid.filter(inRange);
    const breakdown = (keyOf: (e: Expense) => string) => {
      const m = new Map<string, number>();
      if (basis === "commitment") for (const e of active) m.set(keyOf(e), (m.get(keyOf(e)) || 0) + conv(monthlyEquivalent(e), e.currency));
      else
        for (const p of periodPaid) {
          const e = maps.expense.get(p.expenseId);
          if (!e) continue;
          m.set(keyOf(e), (m.get(keyOf(e)) || 0) + conv(actualAmount(p), p.currency));
        }
      return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    };
    const byEntity = breakdown((e) => maps.entity.get(e.entityId)?.shortCode || "—");
    const byCategory = breakdown((e) => e.category || "Uncategorised");
    const byType = breakdown((e) => (e.costType === "fixed" ? "Fixed" : "Variable"));
    const byMethod = breakdown((e) => label.method(e.paymentMethod));

    const topCats = [...groupBy(paid, (p) => maps.expense.get(p.expenseId)?.category || "Other").entries()]
      .map(([c, ps]) => ({ c, t: sum(ps, (p) => conv(actualAmount(p), p.currency)) }))
      .sort((a, b) => b.t - a.t)
      .slice(0, 5)
      .map((x) => x.c);
    const trend = months.map((m) => {
      const row: Record<string, unknown> = { name: fmtMonth(m) };
      topCats.forEach((c, i) => {
        row["c" + i] = sum((byMonth.get(m) || []).filter((p) => (maps.expense.get(p.expenseId)?.category || "Other") === c), (p) => conv(actualAmount(p), p.currency));
      });
      return row;
    });
    const fixedVar = months.map((m) => {
      const ps = byMonth.get(m) || [];
      return {
        name: fmtMonth(m),
        fixed: sum(ps.filter((p) => maps.expense.get(p.expenseId)?.costType === "fixed"), (p) => conv(actualAmount(p), p.currency)),
        variable: sum(ps.filter((p) => maps.expense.get(p.expenseId)?.costType === "variable"), (p) => conv(actualAmount(p), p.currency)),
      };
    });
    return { monthly, expVsAct, byEntity, byCategory, byType, byMethod, trend, topCats, fixedVar };
  }, [payments, active, basis, period, from, to, currency, maps, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const upcomingList = useMemo(() => {
    const open = payments.filter(isOpen).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return open.filter((p) => daysUntil(p.dueDate) <= Math.max(settings.upcomingDays, 30)).slice(0, 15);
  }, [payments, settings.upcomingDays]);

  const flagged = useMemo(() => active.filter((e) => expenseStats(e, data.payments, settings).flagged), [active, data.payments, settings]);
  const alerts = useMemo(() => buildAlerts(active, payments, settings, maps.expense, can("approve")).slice(0, 6), [active, payments, settings, maps.expense, can]);

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  if (settings.simpleMode && !full) return <SimpleDashboard onShowFull={() => setFull(true)} />;

  const m = (v: number) => fmtMoney(v, dispCcy);
  const rangeLabel = from || to ? `${from ? fmtDate(from) : "…"} – ${to ? fmtDate(to) : "…"}` : fmtMonth(period);
  const hasFilters = currency || category || method || status || from || to;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`${data.entityFilter === "all" ? "All entities" : maps.entity.get(data.entityFilter)?.name} · ${rangeLabel} · amounts in ${dispCcy}${currency ? "" : " (converted at Settings rates)"}`}
        actions={
          <>
          {settings.simpleMode && (
            <Button variant="ghost" size="sm" onClick={() => setFull(false)}>
              ← Simple view
            </Button>
          )}
          {can("edit") && (
            <Button variant="outline" size="sm" onClick={() => run(async () => toast(`${await data.runSchedule()} new payment(s) scheduled`))}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh schedule
            </Button>
          )}
          </>
        }
      />

      <Card className="mb-5 flex flex-wrap items-end gap-2 p-3">
        <div className="w-32">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="All currencies" options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </div>
        <div className="w-48">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={settings.categories.map((c) => ({ value: c, label: c }))} />
        </div>
        <div className="w-48">
          <Select value={method} onChange={(e) => setMethod(e.target.value)} placeholder="All payment methods" options={PAYMENT_METHODS.map((x) => ({ value: x.value, label: x.label }))} />
        </div>
        <div className="w-44">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All payment statuses" options={PAYMENT_STATUSES} />
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" title="From" />
          to
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" title="To" />
        </div>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setCurrency("");
              setCategory("");
              setMethod("");
              setStatus("");
              setFrom("");
              setTo("");
            }}
          >
            Clear filters
          </Button>
        )}
        <p className="ml-auto self-center text-[11px] text-slate-400">Entity and month: top bar</p>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label="Monthly recurring commitments" value={m(k.monthly)} sub={`${active.length} active expenses`} icon={Repeat} />
        <Kpi label="Annualized commitments" value={m(k.annual)} sub="Monthly × 12" icon={CalendarRange} />
        <Kpi label={`Actual spend · ${rangeLabel}`} value={m(k.actual)} sub={`${k.actualCount} payments confirmed`} icon={CircleDollarSign} tone="green" />
        <Kpi label={`Upcoming · next ${settings.upcomingDays} days`} value={m(k.upcomingAmt)} sub={`${k.upcoming.length} payments`} icon={CalendarClock} href="/calendar/" />
        <Kpi label="Awaiting processing" value={m(k.processingAmt)} sub={`${k.processing.length} in progress`} icon={Clock} tone="orange" href="/payments/" />
        <Kpi label="Overdue payments" value={m(k.overdueAmt)} sub={`${k.overdue.length} overdue`} icon={AlertTriangle} tone={k.overdue.length ? "red" : "grey"} href="/payments/?tab=overdue" />
        <Kpi label="Automatic card deductions" value={m(k.autoAmt)} sub={`${k.autoCount} expenses · per month`} icon={CreditCard} tone="blue" href="/payments/?tab=auto" />
        <Kpi label="Manual payment obligations" value={m(k.manualAmt)} sub={`${k.manualCount} expenses · per month`} icon={Hand} tone="grey" />
        <Kpi label="Missing invoices" value={String(k.missing.length)} sub={`Due within ${settings.upcomingDays} days or overdue`} icon={FileWarning} tone={k.missing.length ? "orange" : "grey"} href="/payments/?tab=invoices" />
        <Kpi label="Upcoming contract renewals" value={String(k.renewals.length)} sub={`Next ${settings.renewalAlertDays} days`} icon={TrendingUp} tone={k.renewals.length ? "orange" : "grey"} href="/reports/?r=renewals" />
      </div>

      {data.expenses.length === 0 && (
        <Card className="mt-5">
          <Empty
            icon={<Wallet className="h-5 w-5" />}
            title="No recurring expenses yet"
            description="Add your first expense (rent, software, internet…) or import your existing list from Excel. Payment schedules and every figure here are calculated from what you enter."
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
      )}

      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Upcoming payments"
            subtitle="Open payments due in the next 30 days, including overdue"
            actions={
              <Link href="/payments/">
                <Button size="sm" variant="ghost">
                  Payment Center →
                </Button>
              </Link>
            }
          />
          {upcomingList.length === 0 ? (
            <Empty title="Nothing due" description="No open payments in the next 30 days." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Expense</Th>
                  <Th>Vendor</Th>
                  <Th>Entity</Th>
                  <Th className="text-right">Expected</Th>
                  <Th>Due</Th>
                  <Th>Method</Th>
                  <Th>Responsible</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {upcomingList.map((p) => {
                  const e = maps.expense.get(p.expenseId);
                  const d = daysUntil(p.dueDate);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <Td className="max-w-[180px] truncate font-medium text-slate-800">{e?.name}</Td>
                      <Td className="max-w-[140px] truncate">{maps.vendor.get(p.vendorId)?.name}</Td>
                      <Td>{maps.entity.get(p.entityId)?.shortCode}</Td>
                      <Td className="tabular whitespace-nowrap text-right">{fmtMoney(payableAmount(p), p.currency)}</Td>
                      <Td className="whitespace-nowrap">
                        {fmtDate(p.dueDate)}
                        <span className={cn("block text-[11px]", d < 0 ? "text-red-600" : d <= 3 ? "text-amber-600" : "text-slate-400")}>
                          {d < 0 ? `${-d}d overdue` : d === 0 ? "today" : `in ${d}d`}
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap text-xs">{label.method(p.paymentMethod)}</Td>
                      <Td className="text-xs">{e?.responsible || "—"}</Td>
                      <Td>
                        <PaymentStatusBadge p={p} />
                      </Td>
                      <Td>
                        <div className="flex justify-end gap-0.5">
                          {e && (
                            <Link href={`/expenses/view/?id=${e.id}`}>
                              <Button size="icon" variant="ghost" title="Open expense">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                          )}
                          {can("edit") && (
                            <>
                              <Button size="icon" variant="ghost" title="Upload / record invoice" onClick={() => setDrawer({ id: p.id, action: "invoice" })}>
                                <Upload className="h-3.5 w-3.5" />
                              </Button>
                              <Button size="sm" variant={settings.simpleMode ? "primary" : "outline"} onClick={() => setDrawer({ id: p.id, action: settings.simpleMode ? "confirm" : null })}>
                                {settings.simpleMode ? "Mark paid" : "Process"}
                              </Button>
                            </>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Needs attention" subtitle={`${flagged.length} spending alert(s)`} />
          {alerts.length === 0 ? (
            <Empty title="All clear" description="No overdue items, renewals or spending spikes." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="flex gap-3 px-5 py-2.5 hover:bg-slate-50">
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.tone === "red" ? "bg-red-500" : a.tone === "orange" ? "bg-amber-500" : "bg-blue-500")} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-slate-800">{a.title}</span>
                      <span className="block text-xs text-slate-500">{a.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mb-3 mt-6 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">Analytics</h2>
        <div className="inline-flex rounded-lg bg-slate-200/60 p-0.5 text-xs">
          {(["commitment", "actual"] as const).map((b) => (
            <button key={b} onClick={() => setBasis(b)} className={cn("rounded-md px-3 py-1", basis === b ? "bg-white font-medium shadow-sm" : "text-slate-500")}>
              {b === "commitment" ? "Monthly commitment" : `Actual · ${rangeLabel}`}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <ChartCard title="Monthly recurring expenses" subtitle="Confirmed payments, last 12 months" className="xl:col-span-2">
          <SimpleBar data={charts.monthly} currency={dispCcy} />
        </ChartCard>
        <ChartCard title="Expenses by legal entity" subtitle={basis === "commitment" ? "Monthly commitment" : "Actual"}>
          <SimpleBar data={charts.byEntity} currency={dispCcy} horizontal color="#14b8a6" />
        </ChartCard>
        <ChartCard title="Expenses by category">
          <Donut data={charts.byCategory} currency={dispCcy} />
        </ChartCard>
        <ChartCard title="Fixed vs variable" subtitle="Confirmed payments by month">
          <MultiBar
            data={charts.fixedVar}
            keys={[
              { key: "fixed", name: "Fixed", color: "#2f5bea" },
              { key: "variable", name: "Variable", color: "#f59e0b" },
            ]}
            currency={dispCcy}
            stacked
          />
        </ChartCard>
        <ChartCard title="Spending by payment method">
          <Donut data={charts.byMethod} currency={dispCcy} />
        </ChartCard>
        <ChartCard title="Expected vs actual" subtitle="Scheduled amount by due month vs confirmed payments" className="xl:col-span-2">
          <MultiBar
            data={charts.expVsAct}
            keys={[
              { key: "expected", name: "Expected", color: "#94a3b8" },
              { key: "actual", name: "Actual", color: "#2f5bea" },
            ]}
            currency={dispCcy}
          />
        </ChartCard>
        <ChartCard title="Fixed vs variable share" subtitle={basis === "commitment" ? "Monthly commitment" : "Actual"}>
          <Donut data={charts.byType} currency={dispCcy} />
        </ChartCard>
        <ChartCard title="Monthly expense trends" subtitle="Top 5 categories, confirmed payments" className="lg:col-span-2 xl:col-span-3">
          <TrendLines data={charts.trend} keys={charts.topCats.map((c, i) => ({ key: "c" + i, name: c }))} currency={dispCcy} area />
        </ChartCard>
      </div>

      {flagged.length > 0 && (
        <Card className="mt-5">
          <CardHeader title="Variable spending alerts" subtitle={`Above the ${settings.varianceThresholdPct}% threshold (or the expense's own threshold)`} />
          <Table>
            <thead>
              <tr>
                <Th>Expense</Th>
                <Th>Entity</Th>
                <Th className="text-right">Expected</Th>
                <Th className="text-right">Previous</Th>
                <Th className="text-right">Latest</Th>
                <Th className="text-right">vs expected</Th>
              </tr>
            </thead>
            <tbody>
              {flagged.map((e) => {
                const s = expenseStats(e, data.payments, settings);
                return (
                  <tr key={e.id}>
                    <Td>
                      <Link className="font-medium text-brand-700 hover:underline" href={`/expenses/view/?id=${e.id}`}>
                        {e.name}
                      </Link>
                    </Td>
                    <Td>{maps.entity.get(e.entityId)?.shortCode}</Td>
                    <Td className="tabular text-right">{fmtMoney(e.expectedAmount, e.currency)}</Td>
                    <Td className="tabular text-right">{fmtMoney(s.previousActual, e.currency)}</Td>
                    <Td className="tabular text-right">{fmtMoney(s.lastActual, e.currency)}</Td>
                    <Td className="text-right">
                      <Badge tone="red">{s.variancePct !== undefined ? `+${s.variancePct.toFixed(1)}%` : "—"}</Badge>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {drawer && <PaymentDrawer paymentId={drawer.id} initialAction={drawer.action} onClose={() => setDrawer(null)} />}
    </div>
  );
}
