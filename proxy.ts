import type { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

export default function proxy(
  request: NextRequest,
): Promise<NextResponse<unknown>> {
  return auth.middleware({
    loginUrl: "/auth/sign-in",
    publicRoutes: ["/", "/auth/sign-in", "/auth/sign-up", "/desa"],
  })(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|assets/).*)",
  ],
};
