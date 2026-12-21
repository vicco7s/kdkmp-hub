import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthFormCard } from "@/features/auth/AuthFormCard";
import { PortalLoadingCard, PortalShell } from "@/features/auth/PortalShell";
import { getActiveSignupRegistrationCode } from "@/features/auth/signup-settings";
import {
  getResolvedAuthState,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Daftar Akun — KDKMP Hub",
};

async function SignUpGate() {
  await connection();

  const resolved = await getResolvedAuthState();
  if (resolved) {
    redirect(await resolvePostAuthRedirectPath(resolved.decision));
  }

  const { code } = await getActiveSignupRegistrationCode();

  return (
    <AuthFormCard
      mode="sign-up"
      requireRegistrationCode={code.length > 0}
    />
  );
}

export default function SignUpPage() {
  return (
    <PortalShell>
      <Suspense fallback={<PortalLoadingCard />}>
        <SignUpGate />
      </Suspense>
    </PortalShell>
  );
}
