"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Stat } from "@/components/ui";
import { useFeedback } from "@/components/feedback";
import { createRecord, updateRecord } from "@/lib/actions";
import { CURRENCIES } from "@/lib/constants";
import { actualAmount, currentMonth, fmtMoney, isOverdue, monthlyEquivalent, paidMonthOf, sum } from "@/lib/utils";
import type { Entity } from "@/lib/types";

function EntityModal({ open, onClose, entity }: { open: boolean; onClose: () => void; entity: Entity | null }) {
  const { run } = useFeedback();
  const [e, setE] = useState<Omit<Entity, "id">>({ name: "", shortCode: "", country: "", currency: "BHD", active: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setE(entity ? { ...entity } : { name: "", shortCode: "", country: "", currency: "BHD", active: true });
  }, [open, entity]);
  const set = (k: keyof Entity, v: unknown) => setE((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    const ok = await run(async () => {
      if (entity) await updateRecord("entities", entity.id, e as Record<string, unknown>, `Updated entity ${e.name}`);
      else await createRecord("entities", e as Record<string, unknown>, `Created entity ${e.name}`);
      return true;
    }, "Entity saved");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entity ? "Edit entity" : "New legal entity"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!e.name || !e.shortCode}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Legal name" required className="col-span-2">
          <Input value={e.name} onChange={(x) => set("name", x.target.value)} />
        </Field>
        <Field label="Short code" required hint="Used in tables and imports">
          <Input value={e.shortCode} onChange={(x) => set("shortCode", x.target.value.toUpperCase())} />
        </Field>
        <Field label="Functional currency">
          <Select value={e.currency} onChange={(x) => set("currency", x.target.value)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Field>
        <Field label="Country">
          <Input value={e.country} onChange={(x) => set("country", x.target.value)} />
        </Field>
        <Field label="CR number">
          <Input value={e.crNumber || ""} onChange={(x) => set("crNumber", x.target.value)} />
        </Field>
        <Field label="VAT / tax number">
          <Input value={e.vatNumber || ""} onChange={(x) => set("vatNumber", x.target.value)} />
        </Field>
        <Field label="Address" className="col-span-2">
          <Input value={e.address || ""} onChange={(x) => set("address", x.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={e.active} onChange={(x) => set("active", x.target.checked)} /> Active
        </label>
      </div>
    </Modal>
  );
}

export default function EntitiesPage() {
  const { entities, expenses, payments, settings, loading, setEntityFilter } = useData();
  const { can } = useAuth();
  const [edit, setEdit] = useState<Entity | null | "new">(null);
  const month = currentMonth();
  const stats = useMemo(
    () =>
      new Map(
        entities.map((en) => {
          const ex = expenses.filter((e) => e.entityId === en.id && e.status === "active" && !e.archived);
          const ps = payments.filter((p) => p.entityId === en.id);
          return [
            en.id,
            {
              count: ex.length,
              monthlyLocal: sum(ex.filter((e) => e.currency === en.currency), monthlyEquivalent),
              otherCcy: ex.filter((e) => e.currency !== en.currency).length,
              paidThisMonth: sum(ps.filter((p) => (p.status === "paid" || p.status === "reconciled") && paidMonthOf(p) === month && p.currency === en.currency), actualAmount),
              overdue: ps.filter(isOverdue).length,
            },
          ];
        }),
      ),
    [entities, expenses, payments, month],
  );
  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  return (
    <div>
      <PageHeader
        title="Entities"
        description={`${entities.length} legal entities · base reporting currency ${settings.baseCurrency}`}
        actions={
          can("manageEntities") && (
            <Button onClick={() => setEdit("new")}>
              <Plus className="h-4 w-4" /> Add entity
            </Button>
          )
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {entities.map((en) => {
          const s = stats.get(en.id)!;
          return (
            <Card key={en.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-brand-50 p-2 text-brand-700">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{en.name}</p>
                    <p className="text-xs text-slate-500">
                      {en.shortCode} · {en.country} · {en.currency}
                    </p>
                  </div>
                </div>
                <Badge tone={en.active ? "green" : "grey"}>{en.active ? "Active" : "Inactive"}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Stat label="Active expenses" value={s.count} />
                <Stat label="Overdue" value={<span className={s.overdue ? "text-red-600" : ""}>{s.overdue}</span>} />
                <Stat label="Monthly commitment" value={fmtMoney(s.monthlyLocal, en.currency)} sub={s.otherCcy ? `+ ${s.otherCcy} in other currencies` : undefined} />
                <Stat label="Paid this month" value={fmtMoney(s.paidThisMonth, en.currency)} />
              </div>
              <div className="mt-4 flex justify-between border-t border-slate-100 pt-3">
                <Button size="sm" variant="ghost" onClick={() => setEntityFilter(en.id)}>
                  Focus app on this entity
                </Button>
                {can("manageEntities") && (
                  <Button size="icon" variant="ghost" onClick={() => setEdit(en)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <EntityModal open={edit !== null} onClose={() => setEdit(null)} entity={edit === "new" ? null : edit} />
    </div>
  );
}
