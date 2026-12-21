import { sql } from "drizzle-orm";
import { db } from "@/db";
import { securityRateLimits } from "@/db/schema";

export type RateLimitResult = {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
};

/**
 * Atomic persistent rate limiter backed by `security_rate_limits` in Neon Postgres.
 * Safe across serverless instances and concurrent requests.
 */
export async function consumeRateLimit(opts: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): Promise<RateLimitResult> {
  const windowSeconds = Math.max(1, Math.ceil(opts.windowMs / 1000));
  const now = new Date();
  const nextResetAt = new Date(now.getTime() + opts.windowMs);

  const [row] = await db
    .insert(securityRateLimits)
    .values({
      key: opts.key,
      count: 1,
      resetAt: nextResetAt,
    })
    .onConflictDoUpdate({
      target: securityRateLimits.key,
      set: {
        count: sql`CASE WHEN ${securityRateLimits.resetAt} <= now() THEN 1 ELSE ${securityRateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${securityRateLimits.resetAt} <= now() THEN now() + make_interval(secs => ${windowSeconds}::double precision) ELSE ${securityRateLimits.resetAt} END`,
      },
    })
    .returning({
      count: securityRateLimits.count,
      resetAt: securityRateLimits.resetAt,
    });

  // Probabilistic opportunistic cleanup of expired rows (non-blocking).
  if (Math.random() < 0.02) {
    void db
      .delete(securityRateLimits)
      .where(sql`${securityRateLimits.resetAt} < now()`)
      .catch(() => {});
  }

  const count = Number(row?.count ?? 1);
  const resetAtMs = row?.resetAt ? row.resetAt.getTime() : nextResetAt.getTime();
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((resetAtMs - Date.now()) / 1000),
  );

  return {
    allowed: count <= opts.maxRequests,
    count,
    retryAfterSeconds,
  };
}
