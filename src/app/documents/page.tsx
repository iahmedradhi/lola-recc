"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, ExternalLink, Trash2, Upload, FileText, Link2 } from "lucide-react";
import { useAuth, useData, useScoped } from "@/lib/store";
import { Button, Card, Empty, Input, PageHeader, Select, Spinner, Table, Td, Th } from "@/components/ui";
import { DocumentUploadModal } from "@/components/shared";
import { useFeedback } from "@/components/feedback";
import { DOC_TYPES } from "@/lib/constants";
import { deleteDocument, downloadDocument, openDocument } from "@/lib/files";
import { fmtDate, label } from "@/lib/utils";

function DocsInner() {
  const { maps, loading, entityFilter } = useData();
  const scoped = useScoped();
  const { can } = useAuth();
  const { run, confirm } = useFeedback();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [upload, setUpload] = useState(false);
  useEffect(() => setQ(params.get("q") || ""), [params]);

  const rows = useMemo(
    () =>
      scoped.documents.filter((d) => {
        if (type && d.docType !== type) return false;
        if (!q) return true;
        const e = d.expenseId ? maps.expense.get(d.expenseId) : undefined;
        return `${d.name} ${e?.name ?? ""} ${e?.code ?? ""} ${d.vendorId ? maps.vendor.get(d.vendorId)?.name ?? "" : ""} ${d.notes ?? ""}`.toLowerCase().includes(q.toLowerCase());
      }),
    [scoped.documents, type, q, maps],
  );
  const totalKB = rows.reduce((a, d) => a + (d.size || 0), 0) / 1024;

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  return (
    <div>
      <PageHeader
        title="Documents"
        description={`${rows.length} document(s) · ${(totalKB / 1024).toFixed(1)} MB stored`}
        actions={
          can("edit") && (
            <Button onClick={() => setUpload(true)}>
              <Upload className="h-4 w-4" /> Upload document
            </Button>
          )
        }
      />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <Input placeholder="Search file, expense, vendor…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
          <Select className="w-48" value={type} onChange={(e) => setType(e.target.value)} placeholder="All types" options={DOC_TYPES} />
        </div>
        {rows.length === 0 ? (
          <Empty title="No documents" description="Invoices, contracts, receipts and payment proofs appear here once uploaded." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Document</Th>
                <Th>Type</Th>
                <Th>Expense</Th>
                <Th>Vendor</Th>
                <Th>Entity</Th>
                <Th>Uploaded</Th>
                <Th>Size</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const e = d.expenseId ? maps.expense.get(d.expenseId) : undefined;
                return (
                  <tr key={d.id} className="hover:bg-slate-50/60">
                    <Td className="max-w-[260px]">
                      <span className="flex items-center gap-2">
                        {d.storage === "link" ? <Link2 className="h-4 w-4 shrink-0 text-slate-400" /> : <FileText className="h-4 w-4 shrink-0 text-slate-400" />}
                        <span className="truncate font-medium text-slate-800">{d.name}</span>
                      </span>
                      {d.notes && <span className="block truncate text-[11px] text-slate-400">{d.notes}</span>}
                    </Td>
                    <Td className="text-xs">{label.docType(d.docType)}</Td>
                    <Td className="max-w-[180px] truncate text-xs">
                      {e ? (
                        <Link href={`/expenses/view/?id=${e.id}`} className="text-brand-700 hover:underline">
                          {e.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="text-xs">{d.vendorId ? maps.vendor.get(d.vendorId)?.name : "—"}</Td>
                    <Td className="text-xs">{maps.entity.get(d.entityId)?.shortCode}</Td>
                    <Td className="whitespace-nowrap text-xs">
                      {fmtDate(d.uploadedAt?.slice(0, 10))}
                      <span className="block text-slate-400">{d.uploadedBy}</span>
                    </Td>
                    <Td className="text-xs">{d.size ? `${(d.size / 1024).toFixed(0)} KB` : d.storage === "link" ? "link" : "—"}</Td>
                    <Td>
                      <span className="flex justify-end">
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
                              if (await confirm({ title: "Delete document?", message: `"${d.name}" will be removed permanently.`, danger: true, confirmLabel: "Delete" })) run(() => deleteDocument(d), "Document deleted");
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-slate-400" />
                          </Button>
                        )}
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="mt-3 text-[11px] text-slate-400">Files up to 5 MB are stored inside RECC&apos;s database (free plan allows about 1 GB in total). Larger files can be saved as links to Google Drive, OneDrive or Zoho WorkDrive.</p>
      <DocumentUploadModal open={upload} onClose={() => setUpload(false)} defaults={{ docType: "invoice", entityId: entityFilter !== "all" ? entityFilter : undefined }} />
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense>
      <DocsInner />
    </Suspense>
  );
}
