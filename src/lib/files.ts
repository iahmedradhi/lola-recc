"use client";
import { collection, deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { fb } from "./firebase";
import { logActivity, getActor } from "./actions";
import { nowISO } from "./utils";
import type { DocRecord, DocType } from "./types";

/**
 * Files are stored inside Firestore (free Spark plan has no Cloud Storage).
 * Each file is split into ~650 KB base64 chunks in the `documentChunks` collection.
 */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CHUNK_CHARS = 900_000;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export interface UploadMeta {
  docType: DocType;
  entityId: string;
  expenseId?: string;
  paymentId?: string;
  vendorId?: string;
  notes?: string;
  name?: string;
}

export async function uploadFile(file: File, meta: UploadMeta, onProgress?: (pct: number) => void): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`File is larger than 5 MB (${(file.size / 1048576).toFixed(1)} MB). Compress it or save it as a link.`);
  const db = fb().db;
  const ref = doc(collection(db, "documents"));
  const b64 = await fileToBase64(file);
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += CHUNK_CHARS) chunks.push(b64.slice(i, i + CHUNK_CHARS));
  for (let i = 0; i < chunks.length; i++) {
    await setDoc(doc(db, "documentChunks", `${ref.id}_${i}`), { docId: ref.id, index: i, entityId: meta.entityId, data: chunks[i] });
    onProgress?.(Math.round(((i + 1) / (chunks.length + 1)) * 100));
  }
  const record: Omit<DocRecord, "id"> = {
    name: meta.name || file.name,
    docType: meta.docType,
    entityId: meta.entityId,
    expenseId: meta.expenseId,
    paymentId: meta.paymentId,
    vendorId: meta.vendorId,
    notes: meta.notes,
    storage: "firestore",
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    chunkCount: chunks.length,
    uploadedBy: getActor().name,
    uploadedAt: nowISO(),
  };
  await setDoc(ref, JSON.parse(JSON.stringify(record)));
  onProgress?.(100);
  await logActivity("uploaded", "documents", ref.id, `Uploaded ${record.name}`, meta.entityId);
  return ref.id;
}

export async function saveLink(url: string, meta: UploadMeta & { name: string }): Promise<string> {
  const db = fb().db;
  const ref = doc(collection(db, "documents"));
  const record: Omit<DocRecord, "id"> = {
    name: meta.name,
    docType: meta.docType,
    entityId: meta.entityId,
    expenseId: meta.expenseId,
    paymentId: meta.paymentId,
    vendorId: meta.vendorId,
    notes: meta.notes,
    storage: "link",
    url,
    uploadedBy: getActor().name,
    uploadedAt: nowISO(),
  };
  await setDoc(ref, JSON.parse(JSON.stringify(record)));
  await logActivity("linked", "documents", ref.id, `Linked document ${meta.name}`, meta.entityId);
  return ref.id;
}

export async function fetchFileBlob(d: DocRecord): Promise<Blob> {
  const db = fb().db;
  const parts: string[] = [];
  for (let i = 0; i < (d.chunkCount || 0); i++) {
    const snap = await getDoc(doc(db, "documentChunks", `${d.id}_${i}`));
    if (!snap.exists()) throw new Error("Part of this file is missing.");
    parts.push(snap.data().data as string);
  }
  const bin = atob(parts.join(""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: d.mimeType || "application/octet-stream" });
}

export async function openDocument(d: DocRecord) {
  if (d.storage === "link" && d.url) {
    window.open(d.url, "_blank", "noopener");
    return;
  }
  const w = window.open("", "_blank");
  const blob = await fetchFileBlob(d);
  const url = URL.createObjectURL(blob);
  if (w) w.location.href = url;
  else window.open(url, "_blank");
}

export async function downloadDocument(d: DocRecord) {
  if (d.storage === "link" && d.url) return openDocument(d);
  const blob = await fetchFileBlob(d);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = d.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function deleteDocument(d: DocRecord) {
  const db = fb().db;
  for (let i = 0; i < (d.chunkCount || 0); i++) {
    await deleteDoc(doc(db, "documentChunks", `${d.id}_${i}`));
  }
  await deleteDoc(doc(db, "documents", d.id));
  await logActivity("deleted", "documents", d.id, `Deleted document ${d.name}`, d.entityId);
}
