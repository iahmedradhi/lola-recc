"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ListChecks,
  Wallet,
  CalendarDays,
  Store,
  CreditCard,
  Building2,
  FileText,
  BarChart3,
  Users,
  History,
  Settings as SettingsIcon,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  ChevronDown,
} from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { buildAlerts } from "@/lib/metrics";
import { cn, fmtMoney, label } from "@/lib/utils";
import { addMonths, format, parseISO } from "date-fns";

const NAV = [
  { href: "/dashboard/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/expenses/", label: "Recurring Expenses", icon: ListChecks },
  { href: "/payments/", label: "Payments", icon: Wallet },
  { href: "/calendar/", label: "Calendar", icon: CalendarDays },
  { href: "/vendors/", label: "Vendors", icon: Store },
  { href: "/accounts/", label: "Payment Accounts", icon: CreditCard, advanced: true },
  { href: "/entities/", label: "Entities", icon: Building2, advanced: true },
  { href: "/documents/", label: "Documents", icon: FileText },
  { href: "/reports/", label: "Reports", icon: BarChart3 },
  { href: "/users/", label: "Users", icon: Users, perm: "manageUsers" as const },
  { href: "/activity/", label: "Activity Log", icon: History, advanced: true },
  { href: "/settings/", label: "Settings", icon: SettingsIcon },
];

const ENV = process.env.NEXT_PUBLIC_APP_ENV || "production";

function useClickOutside(ref: React.RefObject<HTMLElement | null>, onOut: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, onOut]);
}

function GlobalSearch() {
  const { expenses, vendors, payments, documents, maps } = useData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useClickOutside(ref, () => setOpen(false));

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const out: { key: string; type: string; title: string; sub: string; href: string }[] = [];
    for (const e of expenses) {
      if (`${e.code} ${e.name} ${e.description ?? ""} ${maps.vendor.get(e.vendorId)?.name ?? ""}`.toLowerCase().includes(s))
        out.push({ key: "e" + e.id, type: "Expense", title: `${e.name}`, sub: `${e.code} · ${maps.entity.get(e.entityId)?.shortCode ?? ""}`, href: `/expenses/view/?id=${e.id}` });
    }
    for (const v of vendors) {
      if (`${v.name} ${v.contactName ?? ""} ${v.email ?? ""}`.toLowerCase().includes(s))
        out.push({ key: "v" + v.id, type: "Vendor", title: v.name, sub: v.category ?? "", href: `/vendors/?id=${v.id}` });
    }
    for (const p of payments) {
      if (`${p.invoiceNumber ?? ""} ${p.reference ?? ""} ${p.chequeNumber ?? ""}`.toLowerCase().includes(s))
        out.push({
          key: "p" + p.id,
          type: "Payment",
          title: maps.expense.get(p.expenseId)?.name ?? "Payment",
          sub: `${p.invoiceNumber ? "Inv " + p.invoiceNumber + " · " : ""}${fmtMoney(p.expectedAmount, p.currency)} · ${label.payStatus(p.status)}`,
          href: `/payments/?focus=${p.id}`,
        });
    }
    for (const d of documents) {
      if (d.name.toLowerCase().includes(s)) out.push({ key: "d" + d.id, type: "Document", title: d.name, sub: label.docType(d.docType), href: `/documents/?q=${encodeURIComponent(d.name)}` });
    }
    return out.slice(0, 12);
  }, [q, expenses, vendors, payments, documents, maps]);

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search expenses, vendors, invoices, references…"
        className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/20"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-40 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {results.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">No matches</p>}
          {results.map((r) => (
            <button
              key={r.key}
              onClick={() => {
                setOpen(false);
                setQ("");
                router.push(r.href);
              }}
              className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50"
            >
              <span className="w-16 shrink-0 text-[10px] font-semibold uppercase text-slate-400">{r.type}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm text-slate-800">{r.title}</span>
                <span className="block truncate text-xs text-slate-500">{r.sub}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const { expenses, payments, settings, maps } = useData();
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useClickOutside(ref, () => setOpen(false));
  const alerts = useMemo(() => buildAlerts(expenses, payments, settings, maps.expense, can("approve"), settings.simpleMode), [expenses, payments, settings, maps.expense, can]);
  const urgent = alerts.filter((a) => a.tone === "red").length;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {alerts.length > 0 && (
          <span className={cn("absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-[18px] text-white", urgent ? "bg-red-600" : "bg-amber-500")}>
            {alerts.length > 99 ? "99+" : alerts.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-96 rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800">Notifications</div>
          <div className="max-h-[420px] overflow-y-auto">
            {alerts.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">All clear — nothing needs attention.</p>}
            {alerts.slice(0, 60).map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  setOpen(false);
                  router.push(a.href);
                }}
                className="flex w-full gap-3 border-b border-slate-50 px-4 py-2.5 text-left hover:bg-slate-50"
              >
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.tone === "red" ? "bg-red-500" : a.tone === "orange" ? "bg-amber-500" : "bg-blue-500")} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-slate-800">{a.title}</span>
                  <span className="block text-xs text-slate-500">{a.detail}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { profile, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  if (!profile) return null;
  const initials = profile.name
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-slate-100">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-800 text-xs font-semibold text-white">{initials}</span>
        <span className="hidden text-left xl:block">
          <span className="block text-xs font-medium text-slate-800">{profile.name}</span>
          <span className="block text-[11px] text-slate-500">{label.role(profile.role)}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-60 rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <div className="border-b border-slate-100 px-4 py-2.5">
            <p className="truncate text-sm font-medium text-slate-800">{profile.name}</p>
            <p className="truncate text-xs text-slate-500">{profile.email}</p>
          </div>
          <button onClick={logout} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function PeriodPicker() {
  const { period, setPeriod } = useData();
  const options = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    for (let i = -18; i <= 6; i++) {
      const d = addMonths(new Date(), i);
      out.push({ value: format(d, "yyyy-MM"), label: format(d, "MMM yyyy") });
    }
    if (!out.some((o) => o.value === period)) out.push({ value: period, label: format(parseISO(period + "-01"), "MMM yyyy") });
    return out.reverse();
  }, [period]);
  return (
    <select value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700" title="Reporting period">
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function EntityPicker() {
  const { entities, entityFilter, setEntityFilter } = useData();
  const { profile } = useAuth();
  const visible = profile && profile.entityIds.length ? entities.filter((e) => profile.entityIds.includes(e.id)) : entities;
  return (
    <select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700" title="Entity">
      <option value="all">All entities</option>
      {visible.map((e) => (
        <option key={e.id} value={e.id}>
          {e.shortCode} – {e.name}
        </option>
      ))}
    </select>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const { can } = useAuth();
  const { settings } = useData();
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [pathname]);
  const nav = NAV.filter((n) => (!n.perm || can(n.perm)) && !("advanced" in n && n.advanced && settings.simpleMode));

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-900 text-slate-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">R</div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">RECC</p>
          <p className="truncate text-[11px] text-slate-400">{settings.companyName}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {nav.map((n) => {
          const active = pathname.includes(n.href.replace(/\/$/, ""));
          const Icon = n.icon;
          return (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
              )}
            >
              <Icon className={cn("h-4 w-4", active ? "text-brand-100" : "text-slate-500")} />
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/5 px-5 py-3 text-[11px] text-slate-500">
        {ENV !== "production" && <span className="mr-2 rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold uppercase text-amber-300">{ENV}</span>}
        v1.0 · Base {settings.baseCurrency}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="no-print hidden w-60 shrink-0 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64">{sidebar}</div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setMobileOpen(false)}>
            <button className="m-3 rounded-lg bg-white p-1.5" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4">
          <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <EntityPicker />
              <PeriodPicker />
            </div>
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <div className="flex gap-2 border-b border-slate-200 bg-white px-4 py-2 md:hidden">
          <EntityPicker />
          <PeriodPicker />
        </div>
        <main className="flex-1 overflow-y-auto bg-slate-50">
          <div className="mx-auto max-w-[1500px] p-4 md:p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
