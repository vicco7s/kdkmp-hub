"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

type RefreshStatusButtonProps = {
  label?: string;
  variant?: "primary" | "outline";
  className?: string;
};

export function RefreshStatusButton({
  label = "Cek Status Lagi",
  variant = "primary",
  className = "",
}: RefreshStatusButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleRefresh() {
    startTransition(() => {
      router.refresh();
    });
  }

  const style =
    variant === "primary"
      ? "bg-brand text-brand-foreground hover:bg-brand-hover active:opacity-95"
      : "border border-line bg-white text-ink hover:bg-field active:bg-field-hover";

  return (
    <button
      type="button"
      onClick={handleRefresh}
      disabled={isPending}
      className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 ${style} ${className}`}
    >
      <RefreshCw
        className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
      <span>{isPending ? "Memeriksa status..." : label}</span>
    </button>
  );
}
