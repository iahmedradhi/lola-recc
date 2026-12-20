"use client";
import React, { useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { ShieldCheck, LogOut, Building2 } from "lucide-react";
import { fb } from "@/lib/firebase";
import { useAuth } from "@/lib/store";
import { SEED_ENTITIES } from "@/lib/constants";
import { Button, Field, Input } from "./ui";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[44%] flex-col justify-between bg-navy-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 font-bold">R</div>
          <div>
            <p className="text-sm font-semibold">RECC</p>
            <p className="text-xs text-white/60">Lola Group</p>
          </div>
        </div>
        <div>
          <h1 className="text-3xl font-semibold leading-tight">Recurring Expense &amp; Payment Control Center</h1>
          <p className="mt-3 max-w-md text-sm text-white/70">
            One place to track every recurring commitment across Lola&apos;s entities: schedules, invoices, payment preparation, approvals and confirmations.
          </p>
        </div>
        <p className="text-xs text-white/40">Payments are prepared here and executed through your banks.</p>
      </div>
      <div className="flex flex-1 items-center justify-center bg-white p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}

export default function LoginScreen() {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const friendly = (e: unknown) => {
    const code = (e as { code?: string })?.code || "";
    if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Email or password is incorrect.";
    if (code.includes("email-already-in-use")) return "An account already exists for this email. Sign in instead.";
    if (code.includes("weak-password")) return "Use at least 8 characters for the password.";
    if (code.includes("popup-closed")) return "Sign-in window was closed.";
    if (code.includes("unauthorized-domain")) return "This website address isn't authorised in Firebase. Add it under Authentication → Settings → Authorized domains.";
    return (e as Error)?.message || "Something went wrong.";
  };

  const google = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await signInWithPopup(fb().auth, new GoogleAuthProvider());
    } catch (e) {
      setMsg({ kind: "error", text: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setMsg(null);
    const { auth } = fb();
    try {
      if (mode === "signin") await signInWithEmailAndPassword(auth, email.trim(), password);
      else if (mode === "signup") {
        if (password.length < 8) throw Object.assign(new Error(), { code: "weak-password" });
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name) await updateProfile(cred.user, { displayName: name });
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setMsg({ kind: "info", text: "If this email has an account, a reset link is on its way." });
      }
    } catch (e) {
      setMsg({ kind: "error", text: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <h2 className="text-xl font-semibold text-slate-900">{mode === "signin" ? "Sign in" : mode === "signup" ? "Create your account" : "Reset password"}</h2>
      <p className="mt-1 text-sm text-slate-500">
        {mode === "signup" ? "Use the email address your administrator invited." : "Access is by invitation from an administrator."}
      </p>
      {mode !== "reset" && (
        <>
          <Button variant="outline" className="mt-6 w-full" onClick={google} disabled={busy}>
            <svg className="h-4 w-4" viewBox="0 0 48 48">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Continue with Google
          </Button>
          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" /> or <div className="h-px flex-1 bg-slate-200" />
          </div>
        </>
      )}
      <form onSubmit={submit} className="space-y-3">
        {mode === "signup" && (
          <Field label="Full name">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        )}
        <Field label="Work email">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        {mode !== "reset" && (
          <Field label="Password">
            <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
          </Field>
        )}
        {msg && <p className={msg.kind === "error" ? "text-xs text-red-600" : "text-xs text-blue-700"}>{msg.text}</p>}
        <Button type="submit" className="w-full" loading={busy}>
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-xs">
        {mode === "signin" ? (
          <>
            <button className="text-brand-700 hover:underline" onClick={() => setMode("signup")}>
              Create account
            </button>
            <button className="text-slate-500 hover:underline" onClick={() => setMode("reset")}>
              Forgot password?
            </button>
          </>
        ) : (
          <button className="text-brand-700 hover:underline" onClick={() => setMode("signin")}>
            Back to sign in
          </button>
        )}
      </div>
    </Shell>
  );
}

export function BootstrapScreen() {
  const { bootstrap, logout, state } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const email = state.status === "needsBootstrap" ? state.fbUser.email : "";
  return (
    <Shell>
      <div className="mb-4 inline-flex rounded-full bg-brand-50 p-2.5 text-brand-700">
        <ShieldCheck className="h-5 w-5" />
      </div>
      <h2 className="text-xl font-semibold text-slate-900">Set up the workspace</h2>
      <p className="mt-1 text-sm text-slate-500">
        No one has set up RECC yet. Continuing makes <b>{email}</b> the administrator and creates these entities (you can edit them later):
      </p>
      <ul className="mt-4 space-y-1.5">
        {SEED_ENTITIES.map((e) => (
          <li key={e.shortCode} className="flex items-center gap-2 text-sm text-slate-700">
            <Building2 className="h-3.5 w-3.5 text-slate-400" /> {e.name} <span className="text-xs text-slate-400">· {e.currency}</span>
          </li>
        ))}
      </ul>
      {err && <p className="mt-3 text-xs text-red-600">{err}</p>}
      <div className="mt-6 flex gap-2">
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setErr("");
            try {
              await bootstrap();
            } catch (e) {
              setErr((e as Error).message);
              setBusy(false);
            }
          }}
        >
          Set up as administrator
        </Button>
        <Button variant="ghost" onClick={logout}>
          Sign out
        </Button>
      </div>
    </Shell>
  );
}

export function AccessScreen({ reason }: { reason: string }) {
  const { logout } = useAuth();
  return (
    <Shell>
      <h2 className="text-xl font-semibold text-slate-900">Access pending</h2>
      <p className="mt-2 text-sm text-slate-600">{reason}</p>
      <Button variant="outline" className="mt-6" onClick={logout}>
        <LogOut className="h-4 w-4" /> Sign out
      </Button>
    </Shell>
  );
}

export function NotConfigured() {
  return (
    <Shell>
      <h2 className="text-xl font-semibold text-slate-900">Firebase not configured</h2>
      <p className="mt-2 text-sm text-slate-600">
        Add your Firebase web app settings as environment variables (see <code>.env.example</code> and the README), then rebuild.
      </p>
    </Shell>
  );
}
