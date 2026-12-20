"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";
import { signOutAction } from "@/features/auth/actions";

type SignOutButtonProps = {
  className?: string;
  label?: string;
  variant?: "outline" | "ghost" | "danger" | "solid";
};

const VARIANT_STYLES: Record<
  NonNullable<SignOutButtonProps["variant"]>,
  string
> = {
  outline:
    "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 active:bg-slate-100",
  ghost:
    "bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900",
  danger:
    "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 active:bg-red-200/70",
  solid:
    "bg-brand text-brand-foreground hover:bg-brand-hover active:opacity-95",
};

export function SignOutButton({
  className = "",
  label = "Keluar",
  variant = "outline",
}: SignOutButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleSignOut() {
    setErrorMessage(null);
    startTransition(async () => {
      const result = await signOutAction();
      if (!result.success) {
        setErrorMessage(result.message);
        return;
      }
      router.replace("/auth/sign-in");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={isPending}
        className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_STYLES[variant]} ${className}`}
      >
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isPending ? "Keluar..." : label}</span>
      </button>
      {errorMessage ? (
        <p role="alert" className="text-center text-xs font-medium text-red-700">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
