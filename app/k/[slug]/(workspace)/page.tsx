import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireKoperasiPageAccess } from "@/lib/auth/guards";
import { resolveWorkspaceLandingPath } from "@/lib/navigation";

function RedirectSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="h-10 w-56 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-40 animate-pulse rounded-2xl bg-white shadow-sm" />
      <span className="sr-only">Mengarahkan ke halaman utama KDKMP...</span>
    </div>
  );
}

async function WorkspaceIndexRedirect({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const { ctx } = await requireKoperasiPageAccess({ slug });
  return redirect(
    resolveWorkspaceLandingPath(ctx.koperasi.slug, ctx.koperasi.enabledModules),
  );
}

export default function KoperasiWorkspaceIndexPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<RedirectSkeleton />}>
      <WorkspaceIndexRedirect params={params} />
    </Suspense>
  );
}
