"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, RefreshCw } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { useFeedback } from "@/components/feedback";
import { setSettings } from "@/lib/actions";
import { CURRENCIES } from "@/lib/constants";
import { downloadBlob, todayISO } from "@/lib/utils";
import type { Settings } from "@/lib/types";

export default function SettingsPage() {
  const data = useData();
  const { can } = useAuth();
  const { run, toast } = useFeedback();
  const [s, setS] = useState<Settings>(data.settings);
  const [lists, setLists] = useState({ categories: "", departments: "", costCenters: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setS(data.settings);
    setLists({ categories: data.settings.categories.join("\n"), departments: data.settings.departments.join("\n"), costCenters: data.settings.costCenters.join("\n") });
  }, [data.settings]);
  const admin = can("manageSettings");
  const split = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);

  const save = async () => {
    setBusy(true);
    await run(
      () =>
        setSettings({
          ...s,
          categories: split(lists.categories),
          departments: split(lists.departments),
          costCenters: split(lists.costCenters),
          fxRates: { ...s.fxRates, [s.baseCurrency]: 1 },
        } as unknown as Record<string, unknown>),
      "Settings saved",
    );
    setBusy(false);
  };

  const backup = () => {
    const { entities, vendors, accounts, expenses, payments, documents, users, settings } = data;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), settings, entities, vendors, accounts, expenses, payments, documents, users }, null, 2)], { type: "application/json" });
    downloadBlob(blob, `RECC backup ${todayISO()}.json`);
  };

  return (
    <div className="pb-10">
      <PageHeader
        title="Settings"
        description={admin ? "Application-wide settings. Changes apply to all users." : "Only administrators can change settings."}
        actions={
          admin && (
            <Button onClick={save} loading={busy}>
              Save settings
            </Button>
          )
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="General" />
          <div className="grid grid-cols-2 gap-4 p-5">
            <Field label="Group name">
              <Input disabled={!admin} value={s.companyName} onChange={(e) => setS({ ...s, companyName: e.target.value })} />
            </Field>
            <Field label="Base reporting currency" hint="Dashboard totals are converted to this">
              <Select disabled={!admin} value={s.baseCurrency} onChange={(e) => setS({ ...s, baseCurrency: e.target.value })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
            </Field>
            <Field label="Upcoming window (days)" hint="Upcoming payments and missing invoices">
              <Input disabled={!admin} type="number" value={s.upcomingDays} onChange={(e) => setS({ ...s, upcomingDays: Number(e.target.value) })} />
            </Field>
            <Field label="Renewal alert (days ahead)">
              <Input disabled={!admin} type="number" value={s.renewalAlertDays} onChange={(e) => setS({ ...s, renewalAlertDays: Number(e.target.value) })} />
            </Field>
            <Field label="Variable spend alert threshold (%)" hint="Flags a variable expense when it rises above this">
              <Input disabled={!admin} type="number" value={s.varianceThresholdPct} onChange={(e) => setS({ ...s, varianceThresholdPct: Number(e.target.value) })} />
            </Field>
            <div className="col-span-2 rounded-lg border border-slate-200 p-3">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1" disabled={!admin} checked={s.simpleMode} onChange={(e) => setS({ ...s, simpleMode: e.target.checked })} />
                <span>
                  <b className="text-slate-800">Simple payment tracking</b>
                  <span className="block text-xs text-slate-500">On: just mark payments as paid. Off: full workflow (prepare → approve → send to bank → confirm → reconcile) with Payment Center tabs per method.</span>
                </span>
              </label>
            </div>
            <Field label="Schedule payments ahead (months)">
              <Input disabled={!admin} type="number" min={1} max={12} value={s.scheduleMonthsAhead} onChange={(e) => setS({ ...s, scheduleMonthsAhead: Number(e.target.value) })} />
            </Field>
          </div>
        </Card>
        <Card>
          <CardHeader title={`Exchange rates → ${s.baseCurrency}`} subtitle="Used only to total amounts across currencies. Original amounts are never changed." />
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
            {CURRENCIES.filter((c) => c !== s.baseCurrency).map((c) => (
              <Field key={c} label={`1 ${c} =`}>
                <Input disabled={!admin} type="number" step="0.00001" value={s.fxRates[c] ?? ""} onChange={(e) => setS({ ...s, fxRates: { ...s.fxRates, [c]: Number(e.target.value) } })} />
              </Field>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="Lists" subtitle="One item per line" />
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
            <Field label="Expense categories">
              <Textarea disabled={!admin} rows={12} value={lists.categories} onChange={(e) => setLists({ ...lists, categories: e.target.value })} />
            </Field>
            <Field label="Departments">
              <Textarea disabled={!admin} rows={12} value={lists.departments} onChange={(e) => setLists({ ...lists, departments: e.target.value })} />
            </Field>
            <Field label="Cost centers">
              <Textarea disabled={!admin} rows={12} value={lists.costCenters} onChange={(e) => setLists({ ...lists, costCenters: e.target.value })} />
            </Field>
          </div>
        </Card>
        <Card>
          <CardHeader title="Maintenance" />
          <div className="space-y-4 p-5 text-sm text-slate-600">
            {s.simpleMode && (
              <div className="flex flex-wrap gap-2">
                <span className="w-full text-xs text-slate-500">Hidden from the sidebar in simple mode:</span>
                <Link href="/entities/"><Button size="sm" variant="outline">Entities</Button></Link>
                <Link href="/accounts/"><Button size="sm" variant="outline">Payment accounts</Button></Link>
                <Link href="/activity/"><Button size="sm" variant="outline">Activity log</Button></Link>
              </div>
            )}
            <div className="flex items-center justify-between gap-4">
              <p>Create any missing scheduled payments now (also runs automatically when someone opens the app).</p>
              <Button variant="outline" disabled={!can("edit")} onClick={() => run(async () => toast(`${await data.runSchedule()} new payment(s) scheduled`))}>
                <RefreshCw className="h-4 w-4" /> Run now
              </Button>
            </div>
            <div className="flex items-center justify-between gap-4">
              <p>Download a full backup of all records you can access (JSON). File contents are not included.</p>
              <Button variant="outline" onClick={backup}>
                <Download className="h-4 w-4" /> Backup
              </Button>
            </div>
            <p className="text-xs text-slate-400">
              Environment: {process.env.NEXT_PUBLIC_APP_ENV || "production"} · Firebase project: {process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
