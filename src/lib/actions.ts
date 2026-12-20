"use client";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { fb } from "./firebase";
import { nowISO } from "./utils";
import type { AppUser } from "./types";

let actor: { uid: string; name: string } = { uid: "", name: "" };
export function setActor(u: AppUser | null) {
  actor = u ? { uid: u.id, name: u.name || u.email } : { uid: "", name: "" };
}
export function getActor() {
  return actor;
}

/** Strip undefined and the id field before writing. */
function clean<T extends Record<string, unknown>>(data: T) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === "id" || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export async function logActivity(action: string, targetType: string, targetId: string | undefined, summary: string, entityId?: string) {
  if (!actor.uid) return;
  try {
    await addDoc(collection(fb().db, "activity"), {
      at: nowISO(),
      uid: actor.uid,
      userName: actor.name,
      action,
      targetType,
      targetId: targetId ?? null,
      summary,
      entityId: entityId ?? null,
    });
  } catch (e) {
    console.warn("activity log failed", e);
  }
}

export async function createRecord<T extends Record<string, unknown>>(col: string, data: T, summary: string, entityId?: string, id?: string) {
  const payload = { ...clean(data), createdAt: nowISO(), createdBy: actor.uid };
  let newId = id;
  if (id) {
    await setDoc(doc(fb().db, col, id), payload);
  } else {
    const ref = await addDoc(collection(fb().db, col), payload);
    newId = ref.id;
  }
  await logActivity("created", col, newId, summary, entityId);
  return newId!;
}

export async function updateRecord<T extends Record<string, unknown>>(
  col: string,
  id: string,
  data: T,
  summary: string,
  entityId?: string,
  action = "updated",
) {
  await updateDoc(doc(fb().db, col, id), { ...clean(data), updatedAt: nowISO() });
  await logActivity(action, col, id, summary, entityId);
}

export async function deleteRecord(col: string, id: string, summary: string, entityId?: string) {
  await deleteDoc(doc(fb().db, col, id));
  await logActivity("deleted", col, id, summary, entityId);
}

export async function setSettings(data: Record<string, unknown>) {
  await setDoc(doc(fb().db, "settings", "general"), clean(data), { merge: true });
  await logActivity("updated", "settings", "general", "Updated application settings");
}

/** Next sequential expense code, e.g. RECC-0007. */
export async function nextExpenseCode() {
  const db = fb().db;
  const ref = doc(db, "counters", "expenses");
  const n = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const next = (snap.exists() ? (snap.data().next as number) : 1) || 1;
    tx.set(ref, { next: next + 1 });
    return next;
  });
  return `RECC-${String(n).padStart(4, "0")}`;
}

export { writeBatch, doc, collection, fb };
