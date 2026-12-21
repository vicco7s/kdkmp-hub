export type WsPoolLike = {
  end: () => Promise<void>;
};

export type TxRunner<TTx, TConfig = unknown> = {
  transaction: <TResult>(
    callback: (tx: TTx) => Promise<TResult>,
    config?: TConfig,
  ) => Promise<TResult>;
};

export type LazyNeonDbDeps<
  THttpDb extends object,
  TPool extends WsPoolLike,
  TTx,
  TConfig = unknown,
> = {
  getConnectionString: () => string | undefined;
  createHttpDb: (connectionString: string) => THttpDb;
  createWsPool: (connectionString: string) => TPool;
  createWsDb: (pool: TPool) => TxRunner<TTx, TConfig>;
};

export type LazyNeonDb<THttpDb extends object, TTx, TConfig = unknown> = Omit<
  THttpDb,
  "transaction"
> &
  TxRunner<TTx, TConfig>;

function requireConnectionString(
  getConnectionString: () => string | undefined,
): string {
  const url = getConnectionString()?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is required for database operations. Set it in .env.local or Cloudflare Workers Secrets.",
    );
  }
  return url;
}

/**
 * Lazy Neon database proxy safe for Cloudflare Workers:
 * - Non-transaction queries use stateless HTTP (`createHttpDb`).
 * - Interactive transactions (`db.transaction`) create an ephemeral WebSocket
 *   pool per transaction and always close it in `finally` to prevent
 *   cross-request I/O errors in `workerd`.
 */
export function createLazyNeonDb<
  THttpDb extends object,
  TPool extends WsPoolLike,
  TTx,
  TConfig = unknown,
>(
  deps: LazyNeonDbDeps<THttpDb, TPool, TTx, TConfig>,
): LazyNeonDb<THttpDb, TTx, TConfig> {
  let cachedHttpUrl: string | null = null;
  let cachedHttpDb: THttpDb | null = null;

  function getHttpDb(): THttpDb {
    const url = requireConnectionString(deps.getConnectionString);
    if (!cachedHttpDb || cachedHttpUrl !== url) {
      cachedHttpUrl = url;
      cachedHttpDb = deps.createHttpDb(url);
    }
    return cachedHttpDb;
  }

  async function runTransaction<TResult>(
    callback: (tx: TTx) => Promise<TResult>,
    config?: TConfig,
  ): Promise<TResult> {
    const url = requireConnectionString(deps.getConnectionString);
    const pool = deps.createWsPool(url);
    const wsDb = deps.createWsDb(pool);
    try {
      return await wsDb.transaction(callback, config);
    } finally {
      await pool.end();
    }
  }

  const target = {} as LazyNeonDb<THttpDb, TTx, TConfig>;

  return new Proxy(target, {
    get(_target, prop) {
      if (prop === "transaction") {
        return runTransaction;
      }
      const httpDb = getHttpDb();
      const value = Reflect.get(httpDb, prop, httpDb);
      if (typeof value === "function") {
        return value.bind(httpDb);
      }
      return value;
    },
    has(_target, prop) {
      if (prop === "transaction") return true;
      const httpDb = getHttpDb();
      return prop in httpDb;
    },
  });
}
