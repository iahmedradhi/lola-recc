"use client";
import React, { useState } from "react";
import { Paperclip, Link2, Download, ExternalLink, Trash2, FileText } from "lucide-react";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "./ui";
import { useFeedback } from "./feedback";
import { useAuth, useData, useSimple } from "@/lib/store";
import { DOC_TYPES, CURRENCIES } from "@/lib/constants";
import { MAX_FILE_BYTES, deleteDocument, downloadDocument, openDocument, saveLink, uploadFile, type UploadMeta } from "@/lib/files";
import { createRecord, updateRecord } from "@/lib/actions";
import { fmtDate, label, toneForPayment, toneForExpense, isOverdue, cn, simpleStatus } from "@/lib/utils";
import type { DocRecord, DocType, Expense, Payment, Vendor } from "@/lib/types";

/* Status badges ----------------------------------------------------- */
export function PaymentStatusBadge({ p }: { p: Payment }) {
  const simple = useSimple();
  if (simple) return <Badge tone={toneForPayment(p, true)}>{simpleStatus(p)}</Badge>;
  return <Badge tone={toneForPayment(p)}>{isOverdue(p) ? `Overdue · ${label.payStatus(p.status)}` : label.payStatus(p.status)}</Badge>;
}
export function ExpenseStatusBadge({ e }: { e: Pick<Expense, "status" | "archived"> }) {
  if (e.archived) return <Badge tone="grey">Archived</Badge>;
  return <Badge tone={toneForExpense(e.status)}>{e.status[0].toUpperCase() + e.status.slice(1)}</Badge>;
}

/* Document upload --------------------------------------------------- */
export function DocumentUploadModal({
  open,
  onClose,
  defaults,
  onDone,
  title = "Add document",
}: {
  open: boolean;
  onClose: () => void;
  defaults: Partial<UploadMeta>;
  onDone?: (docId: string) => void;
  title?: string;
}) {
  const { entities, expenses } = useData();
  const { run } = useFeedback();
  const [mode, setMode] = useState<"file" | "link">("file");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [docType, setDocType] = useState<DocType>((defaults.docType as DocType) || "invoice");
  const [entityId, setEntityId] = useState(defaults.entityId || "");
  const [expenseId, setExpenseId] = useState(defaults.expenseId || "");
  const [notes, setNotes] = useState("");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (open) {
      setFile(null);
      setUrl("");
      setName("");
      setNotes("");
      setProgress(0);
      setDocType((defaults.docType as DocType) || "invoice");
      setEntityId(defaults.entityId || "");
      setExpenseId(defaults.expenseId || "");
    }
  }, [open, defaults.docType, defaults.entityId, defaults.expenseId]);

  const exp = expenses.find((e) => e.id === expenseId);
  const effectiveEntity = exp?.entityId || entityId;

  const submit = async () => {
    if (!effectiveEntity) return;
    setBusy(true);
    const meta: UploadMeta = {
      ...defaults,
      docType,
      entityId: effectiveEntity,
      expenseId: expenseId || undefined,
      vendorId: defaults.vendorId || exp?.vendorId,
      notes: notes || undefined,
      name: name || undefined,
    };
    const id = await run(async () => {
      if (mode === "file") {
        if (!file) throw new Error("Choose a file first.");
        return uploadFile(file, meta, setProgress);
      }
      if (!url.startsWith("http")) throw new Error("Enter a full link starting with https://");
      return saveLink(url, { ...meta, name: name || url });
    }, "Document saved");
    setBusy(false);
    if (id) {
      onDone?.(id);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="Files up to 5 MB are stored securely in RECC. For larger files, save a link (Google Drive, OneDrive, Zoho WorkDrive)."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} disabled={!effectiveEntity || (mode === "file" ? !file : !url)}>
            Save document
          </Button>
        </>
      }
    >
      <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
        {(["file", "link"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5", mode === m ? "bg-white shadow-sm" : "text-slate-500")}>
            {m === "file" ? <Paperclip className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {m === "file" ? "Upload file" : "Save link"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {mode === "file" ? (
          <Field label="File" className="col-span-2" hint={file && file.size > MAX_FILE_BYTES ? "This file is over 5 MB — save it as a link instead." : "PDF, image, Excel or Word"}>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            />
          </Field>
        ) : (
          <Field label="Link" className="col-span-2">
            <Input placeholder="https://drive.google.com/…" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
        )}
        <Field label="Display name" hint="Optional">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={file?.name || ""} />
        </Field>
        <Field label="Document type">
          <Select value={docType} onChange={(e) => setDocType(e.target.value as DocType)} options={DOC_TYPES} />
        </Field>
        {!defaults.paymentId && (
          <Field label="Linked expense" hint="Optional">
            <Select value={expenseId} onChange={(e) => setExpenseId(e.target.value)} placeholder="— None —" options={expenses.map((e) => ({ value: e.id, label: `${e.code} · ${e.name}` }))} />
          </Field>
        )}
        {!exp && (
          <Field label="Entity" required>
            <Select value={entityId} onChange={(e) => setEntityId(e.target.value)} placeholder="Select entity" options={entities.map((e) => ({ value: e.id, label: e.name }))} />
          </Field>
        )}
        <Field label="Notes" className="col-span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>
      {busy && mode === "file" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
    </Modal>
  );
}

export function DocumentList({ docs, compact }: { docs: DocRecord[]; compact?: boolean }) {
  const { run, confirm } = useFeedback();
  const { can } = useAuth();
  if (!docs.length) return <p className="py-3 text-xs text-slate-500">No documents attached.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-3 py-2">
          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-slate-800">{d.name}</p>
            <p className="text-[11px] text-slate-500">
              {label.docType(d.docType)} · {fmtDate(d.uploadedAt?.slice(0, 10))}
              {d.size ? ` · ${(d.size / 1024).toFixed(0)} KB` : ""}
              {d.storage === "link" ? " · link" : ""}
              {!compact && d.uploadedBy ? ` · ${d.uploadedBy}` : ""}
            </p>
          </div>
          <Button size="icon" variant="ghost" title="Open" onClick={() => run(() => openDocument(d))}>
            <ExternalLink className="h-4 w-4" />
          </Button>
          {d.storage !== "link" && (
            <Button size="icon" variant="ghost" title="Download" onClick={() => run(() => downloadDocument(d))}>
              <Download className="h-4 w-4" />
            </Button>
          )}
          {can("edit") && (
            <Button
              size="icon"
              variant="ghost"
              title="Delete"
              onClick={async () => {
                if (await confirm({ title: "Delete document?", message: `"${d.name}" will be removed permanently.`, confirmLabel: "Delete", danger: true }))
                  run(() => deleteDocument(d), "Document deleted");
              }}
            >
              <Trash2 className="h-4 w-4 text-slate-400" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/* Vendor form ------------------------------------------------------- */
export const emptyVendor: Omit<Vendor, "id"> = { name: "", active: true };

export function VendorFormModal({
  open,
  onClose,
  vendor,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  vendor?: Vendor | null;
  onSaved?: (id: string) => void;
}) {
  const { settings } = useData();
  const { run } = useFeedback();
  const [v, setV] = useState<Omit<Vendor, "id">>(emptyVendor);
  const [showBank, setShowBank] = useState(false);
  const bankVisible = !settings.simpleMode || showBank || !!(v.iban || v.bankName || v.accountNumber);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (open) setV(vendor ? { ...vendor } : { ...emptyVendor });
  }, [open, vendor]);
  const set = (k: keyof Vendor, val: unknown) => setV((x) => ({ ...x, [k]: val }));
  const save = async () => {
    if (!v.name.trim()) return;
    setBusy(true);
    const id = await run(async () => {
      if (vendor) {
        await updateRecord("vendors", vendor.id, v as Record<string, unknown>, `Updated vendor ${v.name}`);
        return vendor.id;
      }
      return createRecord("vendors", v as Record<string, unknown>, `Created vendor ${v.name}`);
    }, vendor ? "Vendor updated" : "Vendor created");
    setBusy(false);
    if (id) {
      onSaved?.(id);
      onClose();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={vendor ? "Edit vendor" : "New vendor"}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!v.name.trim()}>
            Save vendor
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Vendor name" required className="sm:col-span-2">
          <Input value={v.name} onChange={(e) => set("name", e.target.value)} autoFocus />
        </Field>
        <Field label="Category">
          <Select value={v.category || ""} onChange={(e) => set("category", e.target.value)} placeholder="—" options={settings.categories.map((c) => ({ value: c, label: c }))} />
        </Field>
        <Field label="Contact person">
          <Input value={v.contactName || ""} onChange={(e) => set("contactName", e.target.value)} />
        </Field>
        <Field label="Email">
          <Input type="email" value={v.email || ""} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Phone">
          <Input value={v.phone || ""} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        {!settings.simpleMode && (
        <>
        <Field label="Country">
          <Input value={v.country || ""} onChange={(e) => set("country", e.target.value)} />
        </Field>
        <Field label="Default currency">
          <Select value={v.defaultCurrency || ""} onChange={(e) => set("defaultCurrency", e.target.value)} placeholder="—" options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Field>
        <Field label="VAT / Tax number">
          <Input value={v.vatNumber || ""} onChange={(e) => set("vatNumber", e.target.value)} />
        </Field>
        </>
        )}
        {!bankVisible && (
          <button className="text-left text-xs font-medium text-brand-700 hover:underline sm:col-span-3" onClick={() => setShowBank(true)}>
            + Add bank details (optional)
          </button>
        )}
        {bankVisible && (
        <>
        <div className="sm:col-span-3 mt-2 border-t border-slate-100 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Bank details for transfers</div>
        <Field label="Beneficiary name">
          <Input value={v.beneficiaryName || ""} onChange={(e) => set("beneficiaryName", e.target.value)} />
        </Field>
        <Field label="Bank name">
          <Input value={v.bankName || ""} onChange={(e) => set("bankName", e.target.value)} />
        </Field>
        <Field label="SWIFT / BIC">
          <Input value={v.swift || ""} onChange={(e) => set("swift", e.target.value)} />
        </Field>
        <Field label="IBAN" className="sm:col-span-2">
          <Input value={v.iban || ""} onChange={(e) => set("iban", e.target.value.toUpperCase())} />
        </Field>
        <Field label="Account number">
          <Input value={v.accountNumber || ""} onChange={(e) => set("accountNumber", e.target.value)} />
        </Field>
        <Field label="Bank address" className="sm:col-span-3">
          <Input value={v.bankAddress || ""} onChange={(e) => set("bankAddress", e.target.value)} />
        </Field>
        </>
        )}
        <Field label="Notes" className="sm:col-span-3">
          <Textarea value={v.notes || ""} onChange={(e) => set("notes", e.target.value)} rows={2} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={v.active} onChange={(e) => set("active", e.target.checked)} /> Active vendor
        </label>
      </div>
    </Modal>
  );
}
