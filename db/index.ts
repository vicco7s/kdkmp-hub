import { neon, Pool } from "@neondatabase/serverless";
import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import {
  drizzle as drizzleWs,
  type NeonDatabase,
} from "drizzle-orm/neon-serverless";
import { createLazyNeonDb } from "./client-factory.ts";
import * as schema from "./schema.ts";

type WsTx = Parameters<
  Parameters<NeonDatabase<typeof schema>["transaction"]>[0]
>[0];

function createHttpDb(connectionString: string) {
  const sql = neon(connectionString);
  return drizzleHttp(sql, { schema });
}

function createWsPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    connectionTimeoutMillis: 10000,
  });
}

function createWsDb(pool: Pool) {
  return drizzleWs(pool, { schema });
}

export const db = createLazyNeonDb<
  ReturnType<typeof createHttpDb>,
  Pool,
  WsTx,
  PgTransactionConfig
>({
  getConnectionString: () => process.env.DATABASE_URL,
  createHttpDb,
  createWsPool,
  createWsDb,
});
