"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui";

export default function PageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto mt-24 max-w-md px-4 text-center">
      <h1 className="text-lg font-semibold text-slate-900">This page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-slate-600">Your saved data is safe. Reload to try again.</p>
      <Button className="mt-5" onClick={() => window.location.reload()}>
        Reload
      </Button>
      <p className="mt-6 break-words text-xs text-slate-400">{error.message}</p>
    </div>
  );
}
