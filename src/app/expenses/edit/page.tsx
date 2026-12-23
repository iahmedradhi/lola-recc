"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Button, Card, CardHeader, Checkbox, Field, Input, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { VendorFormModal } from "@/components/shared";
import { useFeedback } from "@/components/feedback";
import { CURRENCIES, EXPENSE_STATUSES, FREQUENCIES, PAYMENT_METHODS, VAT_TREATMENTS } from "@/lib/constants";
import { createRecord, nextExpenseCode, updateRecord } from "@/lib/actions";
import { fmtMoney, monthlyEquivalent } from "@/lib/utils";
import { applyExpenseChange } from "@/lib/schedule";
import type { Expense } from "@/lib/types";

type Draft = Omit<Expense, "id" | "code"> & { code?: string };

const blank = (entityId = "", currency = "BHD"): Draft => ({
  name: "",
  vendorId: "",
  entityId,
  category: "",
  billingFrequency: "monthly",
  paymentFrequency: "monthly",
  startDate: "",
  nextPaymentDate: "",
  autoRenewal: true,
  costType: "fixed",
  expectedAmount: 0,
  currency,
  vatTreatment: "standard",
  paymentMethod: "bank_transfer",
  automatic: false,
  invoiceRequired: true,
  status: "active",
  archived: false,
});

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </Card>
  );
}

function EditInner() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const dup = params.get("dup");
  const { maps, entities, vendors, accounts, settings, users, loading, entityFilter, payments, runSchedule } = useData();
  const { can } = useAuth();
  const { run } = useFeedback();
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [vendorModal, setVendorModal] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const simpleForm = settings.simpleMode && !more;

  useEffect(() => {
    if (loading || d) return;
    const src = maps.expense.get(id || dup || "");
    if (src) {
      const { id: _i, code, createdAt: _c, createdBy: _b, updatedAt: _u, creditBalance: _cr, ...rest } = src;
      void _i; void _c; void _b; void _u; void _cr; // credit is changed on the expense page, never by saving this form
      setD(dup ? { ...rest, name: `${rest.name} (copy)`, status: "active", archived: false } : { ...rest, code });
    } else {
      const ent = entityFilter !== "all" ? maps.entity.get(entityFilter) : entities.length === 1 ? entities[0] : undefined;
      setD({ ...blank(ent?.id || "", ent?.currency || settings.baseCurrency), invoiceRequired: !settings.simpleMode });
    }
  }, [loading, id, dup, maps, entities, entityFilter, settings.baseCurrency, d]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => (x ? { ...x, [k]: v } : x));
  const vendor = d ? maps.vendor.get(d.vendorId) : undefined;
  const entityAccounts = useMemo(() => (d ? accounts.filter((a) => a.entityId === d.entityId && a.active) : []), [accounts, d]);

  if (loading || !d)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  if (!can("edit")) return <p className="text-sm text-slate-600">You have read-only access.</p>;

  const numOrUndef = (s: string) => (s === "" ? undefined : Number(s));

  const save = async () => {
    const errs: string[] = [];
    if (!d.name.trim()) errs.push("Expense name is required");
    if (!d.vendorId) errs.push("Vendor is required");
    if (!d.entityId) errs.push("Legal entity is required");
    if (!d.category) errs.push("Category is required");
    if (d.costType === "fixed" && !(d.expectedAmount > 0)) errs.push("Amount is required for expenses that are the same every time");
    if (!(d.expectedAmount >= 0)) errs.push("Amount can't be negative");
    if (!d.nextPaymentDate) errs.push(settings.simpleMode ? "Next due date is required" : "Next payment date is required");
    if (!d.startDate && d.nextPaymentDate) d.startDate = d.nextPaymentDate;
    if (d.paymentFrequency === "custom" && !(d.customIntervalDays! > 0)) errs.push("Custom frequency needs the number of days");
    if (d.minAmount !== undefined && d.maxAmount !== undefined && d.minAmount > d.maxAmount) errs.push("Minimum amount is above maximum amount");
    if (d.endDate && d.endDate < d.startDate) errs.push("End date is before start date");
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    const savedId = await run(async () => {
      if (id) {
        const before = maps.expense.get(id)!;
        await updateRecord("expenses", id, d as unknown as Record<string, unknown>, `Updated expense ${d.code} ${d.name}`, d.entityId);
        await applyExpenseChange(before, { ...before, ...d, id } as Expense, payments);
        setTimeout(() => runSchedule().catch(() => undefined), 1200);
        return id;
      }
      const code = await nextExpenseCode();
      const newId = await createRecord("expenses", { ...d, code } as unknown as Record<string, unknown>, `Created expense ${code} ${d.name}`, d.entityId);
      setTimeout(() => runSchedule().catch(() => undefined), 1200);
      return newId;
    }, id ? "Expense updated" : "Expense created — payment schedule will be generated");
    setBusy(false);
    if (savedId) router.push(`/expenses/view/?id=${savedId}`);
  };

  const userNames = users.map((u) => u.name);

  return (
    <div className="pb-20">
      <PageHeader
        title={id ? `Edit ${d.code}` : dup ? "Duplicate expense" : "New recurring expense"}
        description={id ? d.name : settings.simpleMode ? "Enter it once. Upcoming payments are created automatically from the next due date." : "Every field marked * is required. Schedules are generated from the next payment date and payment frequency."}
        actions={
          <>
            <Button variant="outline" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button onClick={save} loading={busy}>
              Save expense
            </Button>
          </>
        }
      />
      {errors.length > 0 && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errors.map((e) => (
            <p key={e}>• {e}</p>
          ))}
        </div>
      )}
      {simpleForm ? (
        <Card className="max-w-3xl">
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Field label="Expense name" required className="sm:col-span-2">
              <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Office rent – Seef" autoFocus />
            </Field>
            <Field label="Paid to (vendor)" required>
              <div className="flex gap-2">
                <Select
                  value={d.vendorId}
                  onChange={(e) => {
                    const v = maps.vendor.get(e.target.value);
                    setD((x) => (x ? { ...x, vendorId: e.target.value, category: x.category || v?.category || "" } : x));
                  }}
                  placeholder="Select vendor"
                  options={vendors.filter((v) => v.active || v.id === d.vendorId).map((v) => ({ value: v.id, label: v.name }))}
                />
                <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" title="New vendor" onClick={() => setVendorModal(true)}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </Field>
            <Field label="Entity" required>
              <Select
                value={d.entityId}
                onChange={(e) => {
                  const ent = maps.entity.get(e.target.value);
                  setD((x) => (x ? { ...x, entityId: e.target.value, currency: id ? x.currency : ent?.currency || x.currency, paymentAccountId: undefined } : x));
                }}
                placeholder="Select entity"
                options={entities.filter((e) => e.active).map((e) => ({ value: e.id, label: e.name }))}
              />
            </Field>
            <Field label="Category" required>
              <Select value={d.category} onChange={(e) => set("category", e.target.value)} placeholder="Select category" options={settings.categories.map((x) => ({ value: x, label: x }))} />
            </Field>
            <Field label="Payment method">
              <Select
                value={d.paymentMethod}
                onChange={(e) => {
                  const m = PAYMENT_METHODS.find((x) => x.value === e.target.value)!;
                  setD((x) => (x ? { ...x, paymentMethod: m.value, automatic: m.automatic } : x));
                }}
                options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))}
              />
            </Field>
            <Field label="Amount type">
              <Select value={d.costType} onChange={(e) => set("costType", e.target.value as Expense["costType"])} options={[{ value: "fixed", label: "Same every time" }, { value: "variable", label: "Changes (e.g. electricity)" }]} />
            </Field>
            <Field label={d.costType === "variable" ? "Usual amount (optional)" : "Amount each time"} required={d.costType === "fixed"} hint={d.costType === "variable" ? "You enter the actual bill amount when you mark it paid" : undefined}>
              <div className="flex gap-2">
                <Input type="number" step="0.001" min={0} value={d.expectedAmount || ""} onChange={(e) => set("expectedAmount", Number(e.target.value))} />
                <Select className="w-24" value={d.currency} onChange={(e) => set("currency", e.target.value)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
              </div>
            </Field>
            <Field label="How often" required>
              <Select value={d.paymentFrequency} onChange={(e) => setD((x) => (x ? { ...x, paymentFrequency: e.target.value as Expense["paymentFrequency"], billingFrequency: e.target.value as Expense["billingFrequency"] } : x))} options={FREQUENCIES} />
            </Field>
            {d.paymentFrequency === "custom" ? (
              <Field label="Every how many days" required>
                <Input type="number" min={1} value={d.customIntervalDays ?? ""} onChange={(e) => set("customIntervalDays", numOrUndef(e.target.value))} />
              </Field>
            ) : (
              <div className="hidden sm:block" />
            )}
            <Field label="Next due date" required hint="Each bill then has its own bill, due and payment dates">
              <Input type="date" value={d.nextPaymentDate} onChange={(e) => setD((x) => (x ? { ...x, nextPaymentDate: e.target.value, startDate: id ? x.startDate : e.target.value } : x))} />
            </Field>
            <Field label="Ends on" hint="Leave empty if it continues">
              <Input type="date" value={d.endDate || ""} onChange={(e) => set("endDate", e.target.value || undefined)} />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea value={d.description || ""} onChange={(e) => set("description", e.target.value)} rows={2} />
            </Field>
            <p className="text-xs text-slate-500 sm:col-span-2">
              About <b>{fmtMoney(monthlyEquivalent(d), d.currency)}</b> per month · <b>{fmtMoney(monthlyEquivalent(d) * 12, d.currency)}</b> per year
            </p>
          </div>
          <div className="border-t border-slate-100 px-5 py-3">
            <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setMore(true)}>
              + More details (department, contract renewal, bank details…)
            </button>
          </div>
        </Card>
      ) : (
      <div className="space-y-4">
        {settings.simpleMode && (
          <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setMore(false)}>
            − Fewer details (back to the short form)
          </button>
        )}
        <Section title="Basic information">
          <Field label="Expense name" required className="sm:col-span-2">
            <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Office rent – Seef" autoFocus />
          </Field>
          <Field label="Vendor" required className="sm:col-span-2">
            <div className="flex gap-2">
              <Select
                value={d.vendorId}
                onChange={(e) => {
                  const v = maps.vendor.get(e.target.value);
                  setD((x) =>
                    x
                      ? {
                          ...x,
                          vendorId: e.target.value,
                          category: x.category || v?.category || "",
                          beneficiaryName: x.beneficiaryName || v?.beneficiaryName || v?.name,
                          bankName: x.bankName || v?.bankName,
                          bankAccountDetails: x.bankAccountDetails || v?.iban || v?.accountNumber,
                        }
                      : x,
                  );
                }}
                placeholder="Select vendor"
                options={vendors.filter((v) => v.active || v.id === d.vendorId).map((v) => ({ value: v.id, label: v.name }))}
              />
              <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" title="New vendor" onClick={() => setVendorModal(true)}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </Field>
          <Field label="Description" className="sm:col-span-2 lg:col-span-4">
            <Textarea value={d.description || ""} onChange={(e) => set("description", e.target.value)} rows={2} />
          </Field>
          <Field label="Legal entity" required>
            <Select
              value={d.entityId}
              onChange={(e) => {
                const ent = maps.entity.get(e.target.value);
                setD((x) => (x ? { ...x, entityId: e.target.value, currency: id ? x.currency : ent?.currency || x.currency, paymentAccountId: undefined } : x));
              }}
              placeholder="Select entity"
              options={entities.filter((e) => e.active).map((e) => ({ value: e.id, label: e.name }))}
            />
          </Field>
          <Field label="Department">
            <Select value={d.department || ""} onChange={(e) => set("department", e.target.value || undefined)} placeholder="—" options={settings.departments.map((x) => ({ value: x, label: x }))} />
          </Field>
          <Field label="Cost center">
            <Select value={d.costCenter || ""} onChange={(e) => set("costCenter", e.target.value || undefined)} placeholder="—" options={settings.costCenters.map((x) => ({ value: x, label: x }))} />
          </Field>
          <Field label="Responsible person">
            <Input list="people" value={d.responsible || ""} onChange={(e) => set("responsible", e.target.value || undefined)} />
            <datalist id="people">
              {userNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <Field label="Expense category" required>
            <Select value={d.category} onChange={(e) => set("category", e.target.value)} placeholder="Select category" options={settings.categories.map((x) => ({ value: x, label: x }))} />
          </Field>
          <Field label="Subcategory">
            <Input value={d.subcategory || ""} onChange={(e) => set("subcategory", e.target.value || undefined)} />
          </Field>
          <Field label="Status">
            <Select value={d.status} onChange={(e) => set("status", e.target.value as Expense["status"])} options={EXPENSE_STATUSES} />
          </Field>
        </Section>

        <Section title="Recurrence" subtitle="Billing and payment frequency are independent (e.g. billed monthly, paid quarterly).">
          <Field label="Billing frequency" required>
            <Select value={d.billingFrequency} onChange={(e) => set("billingFrequency", e.target.value as Expense["billingFrequency"])} options={FREQUENCIES} />
          </Field>
          <Field label="Payment frequency" required>
            <Select value={d.paymentFrequency} onChange={(e) => set("paymentFrequency", e.target.value as Expense["paymentFrequency"])} options={FREQUENCIES} />
          </Field>
          {(d.paymentFrequency === "custom" || d.billingFrequency === "custom") && (
            <Field label="Custom interval (days)" required>
              <Input type="number" min={1} value={d.customIntervalDays ?? ""} onChange={(e) => set("customIntervalDays", numOrUndef(e.target.value))} />
            </Field>
          )}
          <Field label="Start date" required>
            <Input type="date" value={d.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
          <Field label="End date" hint="Leave empty for open-ended">
            <Input type="date" value={d.endDate || ""} onChange={(e) => set("endDate", e.target.value || undefined)} />
          </Field>
          <Field label="Next invoice date">
            <Input type="date" value={d.nextInvoiceDate || ""} onChange={(e) => set("nextInvoiceDate", e.target.value || undefined)} />
          </Field>
          <Field label="Next payment date" required hint="First payment the schedule will create">
            <Input type="date" value={d.nextPaymentDate} onChange={(e) => set("nextPaymentDate", e.target.value)} />
          </Field>
          <Field label="Contract renewal date">
            <Input type="date" value={d.renewalDate || ""} onChange={(e) => set("renewalDate", e.target.value || undefined)} />
          </Field>
          <Field label="Cancellation notice period (days)">
            <Input type="number" min={0} value={d.noticePeriodDays ?? ""} onChange={(e) => set("noticePeriodDays", numOrUndef(e.target.value))} />
          </Field>
          <div className="flex items-end pb-2">
            <Checkbox label="Auto-renews" checked={d.autoRenewal} onChange={(v) => set("autoRenewal", v)} />
          </div>
        </Section>

        <Section title="Financial information" subtitle="Estimates are kept separate from actual invoices and payments.">
          <Field label="Fixed or variable" required>
            <Select value={d.costType} onChange={(e) => set("costType", e.target.value as Expense["costType"])} options={[{ value: "fixed", label: "Fixed" }, { value: "variable", label: "Variable (usage-based)" }]} />
          </Field>
          <Field label={d.costType === "variable" ? "Estimated amount (optional)" : "Expected amount (per payment)"} required={d.costType === "fixed"}>
            <Input type="number" step="0.001" min={0} value={d.expectedAmount || ""} onChange={(e) => set("expectedAmount", Number(e.target.value))} />
          </Field>
          <Field label="Currency" required>
            <Select value={d.currency} onChange={(e) => set("currency", e.target.value)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          </Field>
          <Field label="Tax / VAT treatment">
            <Select value={d.vatTreatment} onChange={(e) => set("vatTreatment", e.target.value as Expense["vatTreatment"])} options={VAT_TREATMENTS.map((v) => ({ value: v.value, label: v.label }))} />
          </Field>
          {d.costType === "variable" && (
            <>
              <Field label="Minimum expected amount">
                <Input type="number" step="0.001" value={d.minAmount ?? ""} onChange={(e) => set("minAmount", numOrUndef(e.target.value))} />
              </Field>
              <Field label="Maximum expected amount" hint="Payments above this are flagged">
                <Input type="number" step="0.001" value={d.maxAmount ?? ""} onChange={(e) => set("maxAmount", numOrUndef(e.target.value))} />
              </Field>
              <Field label="Alert threshold (%)" hint={`Default ${settings.varianceThresholdPct}% from Settings`}>
                <Input type="number" value={d.varianceThresholdPct ?? ""} onChange={(e) => set("varianceThresholdPct", numOrUndef(e.target.value))} />
              </Field>
            </>
          )}
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:col-span-2 lg:col-span-1">
            <p>
              Monthly equivalent: <b className="text-slate-900">{fmtMoney(monthlyEquivalent(d), d.currency)}</b>
            </p>
            <p className="mt-1">
              Annualized: <b className="text-slate-900">{fmtMoney(monthlyEquivalent(d) * 12, d.currency)}</b>
            </p>
          </div>
        </Section>

        <Section title="Payment information">
          <Field label="Payment method" required>
            <Select
              value={d.paymentMethod}
              onChange={(e) => {
                const m = PAYMENT_METHODS.find((x) => x.value === e.target.value)!;
                setD((x) => (x ? { ...x, paymentMethod: m.value, automatic: m.automatic, invoiceRequired: m.value === "card_auto" ? false : x.invoiceRequired } : x));
              }}
              options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))}
            />
          </Field>
          <Field label="Payment account" hint={d.entityId && !entityAccounts.length ? "No accounts for this entity yet" : undefined}>
            <Select value={d.paymentAccountId || ""} onChange={(e) => set("paymentAccountId", e.target.value || undefined)} placeholder="—" options={entityAccounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} />
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <Checkbox label="Automatic (no manual action)" checked={d.automatic} onChange={(v) => set("automatic", v)} />
            <Checkbox label="Invoice required before payment" checked={d.invoiceRequired} onChange={(v) => set("invoiceRequired", v)} />
          </div>
          <div />
          {(d.paymentMethod === "bank_transfer" || d.paymentMethod === "cheque") && (
            <>
              <Field label="Beneficiary name">
                <Input value={d.beneficiaryName || ""} onChange={(e) => set("beneficiaryName", e.target.value || undefined)} />
              </Field>
              <Field label="Bank name">
                <Input value={d.bankName || ""} onChange={(e) => set("bankName", e.target.value || undefined)} />
              </Field>
              <Field label="Bank account details / IBAN" className="sm:col-span-2">
                <Input value={d.bankAccountDetails || ""} onChange={(e) => set("bankAccountDetails", e.target.value || undefined)} placeholder={vendor?.iban || ""} />
              </Field>
            </>
          )}
          {d.paymentMethod === "cheque" && (
            <Field label="Cheque arrangement details" className="sm:col-span-2 lg:col-span-4">
              <Textarea value={d.chequeDetails || ""} onChange={(e) => set("chequeDetails", e.target.value || undefined)} rows={2} placeholder="e.g. 12 post-dated cheques handed to landlord, cheque book #…" />
            </Field>
          )}
          <Field label="Payment instructions" className="sm:col-span-2 lg:col-span-4">
            <Textarea value={d.paymentInstructions || ""} onChange={(e) => set("paymentInstructions", e.target.value || undefined)} rows={2} placeholder="Shown on payment preparation and printed instructions" />
          </Field>
        </Section>
      </div>
      )}
      <div className="fixed bottom-0 left-0 right-0 z-20 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-6 py-3 backdrop-blur lg:left-60">
        <Button variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button onClick={save} loading={busy}>
          Save expense
        </Button>
      </div>
      <VendorFormModal open={vendorModal} onClose={() => setVendorModal(false)} onSaved={(vid) => set("vendorId", vid)} />
    </div>
  );
}

export default function EditExpensePage() {
  return (
    <Suspense>
      <EditInner />
    </Suspense>
  );
}
