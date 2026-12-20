"use client";
import React from "react";
import { usePathname } from "next/navigation";
import { AuthProvider, DataProvider, useAuth } from "@/lib/store";
import { FeedbackProvider } from "./feedback";
import { firebaseConfigured } from "@/lib/firebase";
import LoginScreen, { AccessScreen, BootstrapScreen, NotConfigured } from "./LoginScreen";
import AppShell from "./AppShell";
import { Spinner } from "./ui";

function Gate({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  const pathname = usePathname();
  if (!firebaseConfigured) return <NotConfigured />;
  if (state.status === "loading")
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="h-7 w-7" />
      </div>
    );
  if (state.status === "signedOut") return <LoginScreen />;
  if (state.status === "needsBootstrap") return <BootstrapScreen />;
  if (state.status === "noAccess") return <AccessScreen reason={state.reason} />;
  const bare = pathname?.includes("/print");
  return <DataProvider>{bare ? children : <AppShell>{children}</AppShell>}</DataProvider>;
}

export default function ClientRoot({ children }: { children: React.ReactNode }) {
  return (
    <FeedbackProvider>
      <AuthProvider>
        <Gate>{children}</Gate>
      </AuthProvider>
    </FeedbackProvider>
  );
}
