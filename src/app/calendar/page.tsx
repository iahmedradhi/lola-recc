"use client";
import React, { useMemo, useState } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useData, useScoped } from "@/lib/store";
import { Button, Card, PageHeader, Select, Spinner, Table, Td, Th } from "@/components/ui";
import { PaymentStatusBadge } from "@/components/shared";
import PaymentDrawer from "@/components/PaymentDrawer";
import { PAYMENT_METHODS } from "@/lib/constants";
import { cn, fmtDate, fmtMoney, groupBy, payableAmount, sum, toBase, toneForPayment } from "@/lib/utils";

const toneDot = { green: "bg-emerald-500", orange: "bg-amber-500", red: "bg-red-500", blue: "bg-blue-500", grey: "bg-slate-400" };
const toneChip = {
  green: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  orange: "bg-amber-50 text-amber-800 hover:bg-amber-100",
  red: "bg-red-50 text-red-800 hover:bg-red-100",
  blue: "bg-blue-50 text-blue-800 hover:bg-blue-100",
  grey: "bg-slate-100 text-slate-500 hover:bg-slate-200",
};

export default function CalendarPage() {
  const { maps, settings, loading, period, setPeriod } = useData();
  const simple = settings.simpleMode;
  const scoped = useScoped();
  const [view, setView] = useState<"month" | "list">("month");
  const [method, setMethod] = useState("");
  const [drawer, setDrawer] = useState<string | null>(null);
  const month = parseISO(period + "-01");

  const ps = useMemo(() => scoped.payments.filter((p) => p.status !== "cancelled" && (!method || p.paymentMethod === method)), [scoped.payments, method]);
  const byDay = useMemo(() => groupBy(ps, (p) => p.dueDate), [ps]);
  const monthPs = ps.filter((p) => p.period === period).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 0 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 0 }) });
  const total = sum(monthPs, (p) => toBase(payableAmount(p), p.currency, settings));

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  return (
    <div>
      <PageHeader
        title={simple ? "Calendar" : "Payment Calendar"}
        description={`${monthPs.length} payment(s) due in ${format(month, "MMMM yyyy")} · ≈ ${fmtMoney(total, settings.baseCurrency)}`}
        actions={
          <>
            {!simple && <Select className="w-48" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="All methods" options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))} />}
            <div className="inline-flex rounded-lg bg-slate-200/60 p-0.5 text-xs">
              {(["month", "list"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={cn("rounded-md px-3 py-1.5 capitalize", view === v ? "bg-white font-medium shadow-sm" : "text-slate-500")}>
                  {v}
                </button>
              ))}
            </div>
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setPeriod(format(addMonths(month, -1), "yyyy-MM"))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" onClick={() => setPeriod(format(new Date(), "yyyy-MM"))}>
              Today
            </Button>
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setPeriod(format(addMonths(month, 1), "yyyy-MM"))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-500">
        {(simple
          ? [
              ["blue", "To pay"],
              ["green", "Paid"],
              ["red", "Overdue"],
            ]
          : [
              ["green", "Paid / reconciled"],
              ["blue", "Scheduled / prepared"],
              ["orange", "Pending action"],
              ["red", "Overdue"],
            ]
        ).map(([t, l]) => (
          <span key={t} className="flex items-center gap-1.5">
            <span className={cn("h-2 w-2 rounded-full", toneDot[t as keyof typeof toneDot])} /> {l}
          </span>
        ))}
      </div>
      {view === "month" ? (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-semibold uppercase text-slate-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const key = format(d, "yyyy-MM-dd");
              const items = byDay.get(key) || [];
              return (
                <div key={key} className={cn("min-h-[110px] border-b border-r border-slate-100 p-1.5", !isSameMonth(d, month) && "bg-slate-50/60")}>
                  <div className={cn("mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs", isToday(d) ? "bg-brand-600 font-semibold text-white" : isSameMonth(d, month) ? "text-slate-700" : "text-slate-300")}>
                    {format(d, "d")}
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 4).map((p) => {
                      const t = toneForPayment(p, simple);
                      return (
                        <button key={p.id} onClick={() => setDrawer(p.id)} className={cn("block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px]", toneChip[t])} title={`${maps.expense.get(p.expenseId)?.name} · ${fmtMoney(payableAmount(p), p.currency)}`}>
                          {maps.expense.get(p.expenseId)?.name}
                        </button>
                      );
                    })}
                    {items.length > 4 && <p className="px-1 text-[10px] text-slate-500">+{items.length - 4} more</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Due</Th>
                <Th>Expense</Th>
                <Th>Vendor</Th>
                <Th>Entity</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {monthPs.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDrawer(p.id)}>
                  <Td className="whitespace-nowrap">{fmtDate(p.dueDate)}</Td>
                  <Td className="font-medium text-slate-800">{maps.expense.get(p.expenseId)?.name}</Td>
                  <Td>{maps.vendor.get(p.vendorId)?.name}</Td>
                  <Td>{maps.entity.get(p.entityId)?.shortCode}</Td>
                  <Td className="tabular text-right">{fmtMoney(payableAmount(p), p.currency)}</Td>
                  <Td>
                    <PaymentStatusBadge p={p} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {monthPs.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No payments due this month.</p>}
        </Card>
      )}
      {drawer && <PaymentDrawer paymentId={drawer} onClose={() => setDrawer(null)} />}
    </div>
  );
}
