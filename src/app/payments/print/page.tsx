"use client";
import React, { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Button, Spinner } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtMoney, groupBy, label, nowISO, payableAmount, sum } from "@/lib/utils";

function PrintInner() {
  const ids = (useSearchParams().get("ids") || "").split(",").filter(Boolean);
  const { maps, loading, settings } = useData();
  const { profile } = useAuth();
  const payments = useMemo(() => ids.map((id) => maps.payment.get(id)).filter(Boolean) as NonNullable<ReturnType<typeof maps.payment.get>>[], [ids, maps]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading)
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner />
      </div>
    );

  const batches = [...groupBy(payments, (p) => `${p.entityId}|${p.paymentAccountId || ""}|${p.currency}`).entries()];
  const ref = `PI-${nowISO().slice(0, 10).replace(/-/g, "")}-${String(Date.now()).slice(-4)}`;

  return (
    <div className="mx-auto max-w-4xl bg-white p-8 text-slate-900 print:p-0">
      <div className="no-print mb-6 flex items-center justify-between rounded-lg bg-slate-100 px-4 py-3">
        <p className="text-sm text-slate-600">{payments.length} payment(s) · review, then print or save as PDF.</p>
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print
        </Button>
      </div>
      {payments.length === 0 && <p className="text-sm text-slate-500">No payments selected or you don&apos;t have access to them.</p>}
      {batches.map(([key, ps], bi) => {
        const p0 = ps[0];
        const ent = maps.entity.get(p0.entityId);
        const acct = p0.paymentAccountId ? maps.account.get(p0.paymentAccountId) : undefined;
        const total = sum(ps, payableAmount);
        return (
          <section key={key} className={bi > 0 ? "mt-10 break-before-page" : ""}>
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
              <div>
                <p className="text-lg font-bold">{ent?.name}</p>
                <p className="text-xs text-slate-600">
                  {ent?.country}
                  {ent?.crNumber ? ` · CR ${ent.crNumber}` : ""}
                  {ent?.vatNumber ? ` · VAT ${ent.vatNumber}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="text-base font-semibold uppercase tracking-wide">Payment instruction</p>
                <p className="text-xs text-slate-600">
                  Ref {ref}-{bi + 1} · {fmtDate(nowISO().slice(0, 10))}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Debit account</p>
                <p>{acct ? acct.name : "To be selected"}</p>
                <p className="text-xs text-slate-600">
                  {acct?.bankName} {acct?.iban || acct?.accountNumberMasked || ""}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Batch total</p>
                <p className="text-xl font-bold">{fmtMoney(total, p0.currency)}</p>
                <p className="text-xs text-slate-600">{ps.length} payment(s)</p>
              </div>
            </div>
            <table className="mt-4 w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-slate-400 text-left">
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">Beneficiary / bank details</th>
                  <th className="py-1.5 pr-2">Purpose</th>
                  <th className="py-1.5 pr-2">Due</th>
                  <th className="py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {ps.map((p, i) => {
                  const e = maps.expense.get(p.expenseId);
                  const v = maps.vendor.get(p.vendorId);
                  return (
                    <tr key={p.id} className="border-b border-slate-200 align-top">
                      <td className="py-2 pr-2">{i + 1}</td>
                      <td className="py-2 pr-2">
                        <p className="font-semibold">{e?.beneficiaryName || v?.beneficiaryName || v?.name}</p>
                        <p>{e?.bankName || v?.bankName}</p>
                        <p className="font-mono">{e?.bankAccountDetails || v?.iban || v?.accountNumber}</p>
                        {v?.swift && <p>SWIFT: {v.swift}</p>}
                        {p.paymentMethod === "cheque" && <p>Cheque{p.chequeNumber ? ` #${p.chequeNumber}` : ""}</p>}
                      </td>
                      <td className="py-2 pr-2">
                        <p>{e?.name}</p>
                        <p className="text-slate-600">
                          {e?.code}
                          {p.invoiceNumber ? ` · Inv ${p.invoiceNumber}` : ""} · {label.method(p.paymentMethod)}
                        </p>
                        {e?.paymentInstructions && <p className="mt-1 italic text-slate-600">{e.paymentInstructions}</p>}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-2">{fmtDate(p.dueDate)}</td>
                      <td className="whitespace-nowrap py-2 text-right font-semibold">{fmtMoney(payableAmount(p), p.currency)}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={4} className="py-2 text-right font-semibold">
                    Total
                  </td>
                  <td className="py-2 text-right font-bold">{fmtMoney(total, p0.currency)}</td>
                </tr>
              </tbody>
            </table>
            <div className="mt-12 grid grid-cols-3 gap-8 text-[11px]">
              {[
                { t: "Prepared by", n: ps[0].preparedBy || profile?.name },
                { t: "Approved by", n: ps.every((p) => p.approvedBy) ? ps[0].approvedBy : "" },
                { t: "Authorised signatory", n: "" },
              ].map((s) => (
                <div key={s.t}>
                  <div className="h-10 border-b border-slate-500" />
                  <p className="mt-1 font-semibold">{s.t}</p>
                  <p className="text-slate-600">{s.n || "Name:"}</p>
                  <p className="text-slate-600">Date:</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      <p className="mt-10 text-[10px] text-slate-400">
        Generated by RECC · {settings.companyName} · {fmtDateTime(nowISO())} · {profile?.email}. This instruction does not execute any payment; transfer through the bank.
      </p>
    </div>
  );
}

export default function PrintPage() {
  return (
    <Suspense>
      <PrintInner />
    </Suspense>
  );
}
