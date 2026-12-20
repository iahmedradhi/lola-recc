"use client";
import React, { useEffect, useState } from "react";
import { CreditCard, Landmark, Pencil, Plus, Trash2, Banknote, BookOpen } from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { useFeedback } from "@/components/feedback";
import { createRecord, deleteRecord, updateRecord } from "@/lib/actions";
import { CURRENCIES } from "@/lib/constants";
import { fmtMoney, monthlyEquivalent, sum } from "@/lib/utils";
import type { PaymentAccount } from "@/lib/types";

const TYPES = [
  { value: "bank", label: "Bank account" },
  { value: "card", label: "Company card" },
  { value: "cheque_book", label: "Cheque book" },
  { value: "cash", label: "Petty cash" },
];
const ICON = { bank: Landmark, card: CreditCard, cheque_book: BookOpen, cash: Banknote };

function AccountModal({ open, onClose, account }: { open: boolean; onClose: () => void; account: PaymentAccount | null }) {
  const { entities, maps } = useData();
  const { run } = useFeedback();
  const [a, setA] = useState<Omit<PaymentAccount, "id">>({ name: "", type: "bank", entityId: "", currency: "BHD", active: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setA(account ? { ...account } : { name: "", type: "bank", entityId: "", currency: "BHD", active: true });
  }, [open, account]);
  const set = (k: keyof PaymentAccount, v: unknown) => setA((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    const ok = await run(
      async () => {
        if (account) await updateRecord("paymentAccounts", account.id, a as Record<string, unknown>, `Updated payment account ${a.name}`, a.entityId);
        else await createRecord("paymentAccounts", a as Record<string, unknown>, `Created payment account ${a.name}`, a.entityId);
        return true;
      },
      "Account saved",
    );
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={account ? "Edit payment account" : "New payment account"}
      description="Store only masked numbers here (last 4 digits). Never store full card numbers."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!a.name || !a.entityId}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Account name" required className="col-span-2">
          <Input value={a.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. NBB Current – BHD" />
        </Field>
        <Field label="Type">
          <Select value={a.type} onChange={(e) => set("type", e.target.value)} options={TYPES} />
        </Field>
        <Field label="Entity" required>
          <Select
            value={a.entityId}
            onChange={(e) => {
              set("entityId", e.target.value);
              const c = maps.entity.get(e.target.value)?.currency;
              if (c && !account) set("currency", c);
            }}
            placeholder="Select"
            options={entities.map((e) => ({ value: e.id, label: e.name }))}
          />
        </Field>
        <Field label="Bank / issuer">
          <Input value={a.bankName || ""} onChange={(e) => set("bankName", e.target.value)} />
        </Field>
        <Field label="Currency">
          <Select value={a.currency} onChange={(e) => set("currency", e.target.value)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Field>
        {a.type === "card" ? (
          <>
            <Field label="Card last 4 digits">
              <Input maxLength={4} value={a.cardLast4 || ""} onChange={(e) => set("cardLast4", e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label="Card holder">
              <Input value={a.cardHolder || ""} onChange={(e) => set("cardHolder", e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Account no. (masked)" hint="e.g. ****4521">
              <Input value={a.accountNumberMasked || ""} onChange={(e) => set("accountNumberMasked", e.target.value)} />
            </Field>
            <Field label="IBAN">
              <Input value={a.iban || ""} onChange={(e) => set("iban", e.target.value.toUpperCase())} />
            </Field>
          </>
        )}
        <Field label="Notes" className="col-span-2">
          <Textarea value={a.notes || ""} onChange={(e) => set("notes", e.target.value)} rows={2} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={a.active} onChange={(e) => set("active", e.target.checked)} /> Active
        </label>
      </div>
    </Modal>
  );
}

export default function AccountsPage() {
  const { maps, expenses, loading } = useData();
  const scoped = useScoped();
  const { can } = useAuth();
  const { run, confirm } = useFeedback();
  const [edit, setEdit] = useState<PaymentAccount | null | "new">(null);
  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  return (
    <div>
      <PageHeader
        title="Payment Accounts"
        description="Bank accounts, company cards and cheque books that payments are made from"
        actions={
          can("approve") && (
            <Button onClick={() => setEdit("new")}>
              <Plus className="h-4 w-4" /> Add account
            </Button>
          )
        }
      />
      {scoped.accounts.length === 0 ? (
        <Card>
          <Empty title="No payment accounts" description="Add the bank accounts and cards each entity pays from. Finance managers and administrators can add accounts." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {scoped.accounts.map((a) => {
            const Icon = ICON[a.type];
            const linked = expenses.filter((e) => e.paymentAccountId === a.id && e.status === "active" && !e.archived);
            return (
              <Card key={a.id} className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-navy-900 p-2 text-white">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500">{maps.entity.get(a.entityId)?.name}</p>
                    </div>
                  </div>
                  <Badge tone={a.active ? "green" : "grey"}>{a.active ? "Active" : "Inactive"}</Badge>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <span>{TYPES.find((t) => t.value === a.type)?.label}</span>
                  <span className="text-right">{a.currency}</span>
                  <span>{a.bankName || "—"}</span>
                  <span className="text-right font-mono">{a.type === "card" ? (a.cardLast4 ? `•••• ${a.cardLast4}` : "") : a.accountNumberMasked || ""}</span>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-500">
                    {linked.length} active expense(s) · {fmtMoney(sum(linked.filter((e) => e.currency === a.currency), monthlyEquivalent), a.currency)}/mo
                  </span>
                  {can("approve") && (
                    <span className="flex">
                      <Button size="icon" variant="ghost" onClick={() => setEdit(a)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={async () => {
                          if (linked.length) return run(async () => { throw new Error("This account is used by active expenses — deactivate it instead."); });
                          if (await confirm({ title: `Delete ${a.name}?`, danger: true, confirmLabel: "Delete" })) run(() => deleteRecord("paymentAccounts", a.id, `Deleted payment account ${a.name}`, a.entityId), "Account deleted");
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-slate-400" />
                      </Button>
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <AccountModal open={edit !== null} onClose={() => setEdit(null)} account={edit === "new" ? null : edit} />
    </div>
  );
}
