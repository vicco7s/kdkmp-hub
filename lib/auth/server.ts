import { createNeonAuth } from "@neon/auth/next/server";
import { createLazyAuth } from "./server-lazy";

function readRequiredAuthEnv(): { baseUrl: string; secret: string } {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
  const secret = process.env.NEON_AUTH_COOKIE_SECRET?.trim();

  if (!baseUrl) {
    throw new Error(
      "NEON_AUTH_BASE_URL is required for Neon Auth. Set it in .env.local or Cloudflare Workers Secrets.",
    );
  }
  if (!secret) {
    throw new Error(
      "NEON_AUTH_COOKIE_SECRET is required for Neon Auth. Set it in .env.local or Cloudflare Workers Secrets.",
    );
  }

  return { baseUrl, secret };
}

export const auth = createLazyAuth(
  () => {
    const { baseUrl, secret } = readRequiredAuthEnv();
    return createNeonAuth({
      baseUrl,
      cookies: {
        secret,
        sessionDataTtl: 60,
      },
    });
  },
  () =>
    `${process.env.NEON_AUTH_BASE_URL?.trim() ?? ""}::${process.env.NEON_AUTH_COOKIE_SECRET?.trim() ?? ""}`,
);
