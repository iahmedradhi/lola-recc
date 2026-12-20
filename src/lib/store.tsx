"use client";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Query,
} from "firebase/firestore";
import { fb, firebaseConfigured } from "./firebase";
import { setActor, logActivity } from "./actions";
import { DEFAULT_SETTINGS, SEED_ENTITIES } from "./constants";
import { currentMonth, nowISO } from "./utils";
import { generateSchedule } from "./schedule";
import type {
  ActivityEntry,
  AppUser,
  DocRecord,
  Entity,
  Expense,
  Invite,
  Payment,
  PaymentAccount,
  Role,
  Settings,
  Vendor,
} from "./types";

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "needsBootstrap"; fbUser: User }
  | { status: "noAccess"; fbUser: User; reason: string }
  | { status: "ready"; fbUser: User; profile: AppUser };

interface AuthCtx {
  state: AuthState;
  profile: AppUser | null;
  role: Role | null;
  can: (perm: Permission) => boolean;
  bootstrap: () => Promise<void>;
  logout: () => Promise<void>;
}

export type Permission = "edit" | "approve" | "manageUsers" | "manageSettings" | "manageEntities" | "delete";

const AuthContext = createContext<AuthCtx | null>(null);

function permissionFor(role: Role | null, perm: Permission) {
  if (!role) return false;
  switch (perm) {
    case "edit":
      return role !== "viewer";
    case "approve":
    case "manageEntities":
    case "delete":
      return role === "admin" || role === "finance_manager";
    case "manageUsers":
    case "manageSettings":
      return role === "admin";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: firebaseConfigured ? "loading" : "signedOut" });

  const resolveProfile = useCallback(async (u: User) => {
    const { db } = fb();
    const userRef = doc(db, "users", u.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const profile = { id: snap.id, ...snap.data() } as AppUser;
        if (!profile.active) {
          setState({ status: "noAccess", fbUser: u, reason: "Your account has been deactivated. Contact an administrator." });
          return;
        }
        updateDoc(userRef, { lastLoginAt: nowISO() }).catch(() => undefined);
        setActor(profile);
        setState({ status: "ready", fbUser: u, profile });
        return;
      }
      const email = (u.email || "").toLowerCase();
      if (email) {
        const inv = await getDoc(doc(db, "invites", email)).catch(() => null);
        if (inv && inv.exists()) {
          const i = inv.data() as Invite;
          const profile: Omit<AppUser, "id"> = {
            email,
            name: i.name || u.displayName || email,
            role: i.role,
            entityIds: i.entityIds || [],
            active: true,
            createdAt: nowISO(),
            lastLoginAt: nowISO(),
          };
          await setDoc(userRef, profile);
          await deleteDoc(doc(db, "invites", email)).catch(() => undefined);
          const full = { id: u.uid, ...profile };
          setActor(full);
          await logActivity("joined", "users", u.uid, `${full.name} accepted invitation as ${i.role}`);
          setState({ status: "ready", fbUser: u, profile: full });
          return;
        }
      }
      const boot = await getDoc(doc(db, "meta", "bootstrap"));
      if (!boot.exists()) {
        setState({ status: "needsBootstrap", fbUser: u });
        return;
      }
      setState({
        status: "noAccess",
        fbUser: u,
        reason: `No invitation found for ${u.email}. Ask an administrator to invite this email address.`,
      });
    } catch (e) {
      console.error(e);
      setState({ status: "noAccess", fbUser: u, reason: "Could not load your access profile. " + (e as Error).message });
    }
  }, []);

  useEffect(() => {
    if (!firebaseConfigured) return;
    const { auth } = fb();
    return onAuthStateChanged(auth, (u) => {
      if (!u) {
        setActor(null);
        setState({ status: "signedOut" });
      } else {
        setState({ status: "loading" });
        resolveProfile(u);
      }
    });
  }, [resolveProfile]);

  const bootstrap = useCallback(async () => {
    if (state.status !== "needsBootstrap") return;
    const u = state.fbUser;
    const { db } = fb();
    const email = (u.email || "").toLowerCase();
    const profile: Omit<AppUser, "id"> = {
      email,
      name: u.displayName || email,
      role: "admin",
      entityIds: [],
      active: true,
      createdAt: nowISO(),
      lastLoginAt: nowISO(),
    };
    const b1 = writeBatch(db);
    b1.set(doc(db, "meta", "bootstrap"), { adminUid: u.uid, at: nowISO() });
    b1.set(doc(db, "users", u.uid), profile);
    await b1.commit();
    const b2 = writeBatch(db);
    b2.set(doc(db, "settings", "general"), DEFAULT_SETTINGS);
    for (const e of SEED_ENTITIES) {
      b2.set(doc(collection(db, "entities")), { ...e, active: true, createdAt: nowISO() });
    }
    await b2.commit();
    const full = { id: u.uid, ...profile };
    setActor(full);
    await logActivity("initialized", "workspace", undefined, "Workspace initialized with Lola entities and default settings");
    setState({ status: "ready", fbUser: u, profile: full });
  }, [state]);

  const logout = useCallback(async () => {
    await signOut(fb().auth);
  }, []);

  const profile = state.status === "ready" ? state.profile : null;
  const role = profile?.role ?? null;
  const value = useMemo<AuthCtx>(
    () => ({ state, profile, role, can: (p) => permissionFor(role, p), bootstrap, logout }),
    [state, profile, role, bootstrap, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

interface DataCtx {
  loading: boolean;
  entities: Entity[];
  vendors: Vendor[];
  accounts: PaymentAccount[];
  expenses: Expense[];
  payments: Payment[];
  documents: DocRecord[];
  users: AppUser[];
  invites: Invite[];
  activity: ActivityEntry[];
  settings: Settings;
  maps: {
    entity: Map<string, Entity>;
    vendor: Map<string, Vendor>;
    account: Map<string, PaymentAccount>;
    expense: Map<string, Expense>;
    payment: Map<string, Payment>;
  };
  /** Global UI filters */
  entityFilter: string; // "all" or entity id
  setEntityFilter: (id: string) => void;
  period: string; // YYYY-MM
  setPeriod: (p: string) => void;
  runSchedule: () => Promise<number>;
}

const DataContext = createContext<DataCtx | null>(null);

function useLocal(key: string, initial: string): [string, (v: string) => void] {
  const [v, setV] = useState(initial);
  useEffect(() => {
    try {
      const s = localStorage.getItem(key);
      if (s) setV(s);
    } catch {
      /* ignore */
    }
  }, [key]);
  const set = useCallback(
    (nv: string) => {
      setV(nv);
      try {
        localStorage.setItem(key, nv);
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [v, set];
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [entities, setEntities] = useState<Entity[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [documents, setDocuments] = useState<DocRecord[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [entityFilter, setEntityFilter] = useLocal("recc.entity", "all");
  const [period, setPeriod] = useLocal("recc.period", currentMonth());

  useEffect(() => {
    if (!profile) return;
    const { db } = fb();
    const restricted = profile.entityIds.length > 0;
    const scoped = (name: string): Query =>
      restricted ? query(collection(db, name), where("entityId", "in", profile.entityIds.slice(0, 30))) : query(collection(db, name));
    const mark = (k: string) => setLoaded((l) => (l[k] ? l : { ...l, [k]: true }));
    const sub = <T,>(q: Query, k: string, set: (v: T[]) => void) =>
      onSnapshot(
        q,
        (s) => {
          set(s.docs.map((d) => ({ id: d.id, ...d.data() }) as T));
          mark(k);
        },
        (err) => {
          console.warn(`listener ${k} failed`, err);
          mark(k);
        },
      );
    const unsubs = [
      sub<Entity>(query(collection(db, "entities")), "entities", setEntities),
      sub<Vendor>(query(collection(db, "vendors")), "vendors", setVendors),
      sub<PaymentAccount>(scoped("paymentAccounts"), "accounts", setAccounts),
      sub<Expense>(scoped("expenses"), "expenses", setExpenses),
      sub<Payment>(scoped("payments"), "payments", setPayments),
      sub<DocRecord>(scoped("documents"), "documents", setDocuments),
      sub<AppUser>(query(collection(db, "users")), "users", setUsers),
      onSnapshot(
        doc(db, "settings", "general"),
        (s) => {
          if (s.exists()) setSettingsState({ ...DEFAULT_SETTINGS, ...(s.data() as Partial<Settings>) });
          mark("settings");
        },
        () => mark("settings"),
      ),
    ];
    if (profile.role === "admin") unsubs.push(sub<Invite>(query(collection(db, "invites")), "invites", setInvites));
    if (profile.role === "admin" || profile.role === "finance_manager" || !restricted) {
      unsubs.push(sub<ActivityEntry>(query(collection(db, "activity"), orderBy("at", "desc"), limit(1000)), "activity", setActivity));
    }
    return () => unsubs.forEach((u) => u());
  }, [profile]);

  const loading = !["entities", "expenses", "payments", "settings"].every((k) => loaded[k]);

  const maps = useMemo(
    () => ({
      entity: new Map(entities.map((x) => [x.id, x])),
      vendor: new Map(vendors.map((x) => [x.id, x])),
      account: new Map(accounts.map((x) => [x.id, x])),
      expense: new Map(expenses.map((x) => [x.id, x])),
      payment: new Map(payments.map((x) => [x.id, x])),
    }),
    [entities, vendors, accounts, expenses, payments],
  );

  const latest = useRef({ expenses, payments, settings });
  latest.current = { expenses, payments, settings };
  const runSchedule = useCallback(async () => {
    const { expenses: e, payments: p, settings: s } = latest.current;
    return generateSchedule(e, p, s);
  }, []);

  // Keep the payment schedule topped up once per session for editors.
  const ranOnce = useRef(false);
  useEffect(() => {
    if (loading || ranOnce.current || !profile || profile.role === "viewer") return;
    ranOnce.current = true;
    const t = setTimeout(() => runSchedule().catch(() => undefined), 1500);
    return () => clearTimeout(t);
  }, [loading, profile, runSchedule]);

  const sorted = useMemo(
    () => ({
      entities: [...entities].sort((a, b) => a.name.localeCompare(b.name)),
      vendors: [...vendors].sort((a, b) => a.name.localeCompare(b.name)),
      accounts: [...accounts].sort((a, b) => a.name.localeCompare(b.name)),
      expenses: [...expenses].sort((a, b) => (a.code || "").localeCompare(b.code || "")),
      payments: [...payments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      documents: [...documents].sort((a, b) => (b.uploadedAt || "").localeCompare(a.uploadedAt || "")),
      users: [...users].sort((a, b) => a.name.localeCompare(b.name)),
    }),
    [entities, vendors, accounts, expenses, payments, documents, users],
  );

  const value: DataCtx = {
    loading,
    ...sorted,
    invites,
    activity,
    settings,
    maps,
    entityFilter,
    setEntityFilter,
    period,
    setPeriod,
    runSchedule,
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const c = useContext(DataContext);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}

export function useSimple() {
  return useData().settings.simpleMode;
}

/** Records filtered by the global entity selector. */
export function useScoped() {
  const d = useData();
  return useMemo(() => {
    const f = d.entityFilter;
    const match = (x: { entityId: string }) => f === "all" || x.entityId === f;
    return {
      expenses: d.expenses.filter(match),
      payments: d.payments.filter(match),
      documents: d.documents.filter(match),
      accounts: d.accounts.filter(match),
    };
  }, [d.entityFilter, d.expenses, d.payments, d.documents, d.accounts]);
}
