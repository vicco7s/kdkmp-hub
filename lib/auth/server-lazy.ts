/**
 * Lazily instantiates a Neon Auth client on first property access so
 * Cloudflare Workers request-scoped secrets (`process.env`) are never read
 * at module evaluation / build time.
 */
export function createLazyAuth<T extends object>(
  factory: () => T,
  getCacheKey?: () => string,
): T {
  let cachedKey: string | null = null;
  let cachedInstance: T | null = null;

  function resolve(): T {
    const key = getCacheKey ? getCacheKey() : "__default__";
    if (!cachedInstance || cachedKey !== key) {
      cachedInstance = factory();
      cachedKey = key;
    }
    return cachedInstance;
  }

  return new Proxy({} as T, {
    get(_target, prop) {
      const instance = resolve();
      const value = Reflect.get(instance, prop, instance);
      if (typeof value === "function") {
        return value.bind(instance);
      }
      return value;
    },
    has(_target, prop) {
      const instance = resolve();
      return prop in instance;
    },
  });
}
