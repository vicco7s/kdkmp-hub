import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

const globalForDb = globalThis as typeof globalThis & {
  __kdkmpPgPool?: Pool;
  __kdkmpDrizzleDb?: NodePgDatabase<typeof schema>;
};

function createPool(): Pool {
  const newPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000,
  });

  newPool.on("error", (err: Error & { code?: string }) => {
    const code = typeof err.code === "string" ? err.code : "UNKNOWN";
    console.error(
      `[db] Unexpected idle pool client error (${err.name}: ${code})`,
    );
  });

  return newPool;
}

export const pool: Pool = globalForDb.__kdkmpPgPool ?? createPool();

export const db: NodePgDatabase<typeof schema> =
  globalForDb.__kdkmpDrizzleDb ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__kdkmpPgPool = pool;
  globalForDb.__kdkmpDrizzleDb = db;
}
