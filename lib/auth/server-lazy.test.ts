import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLazyAuth } from "./server-lazy.ts";

describe("createLazyAuth", () => {
  it("does not invoke factory on creation", () => {
    let calls = 0;
    createLazyAuth(() => {
      calls += 1;
      return { tag: "instance" };
    });
    assert.equal(calls, 0);
  });

  it("caches instance for matching config key and preserves method receiver", () => {
    let calls = 0;
    let secret = "secret-a";

    const lazyAuth = createLazyAuth(
      () => {
        calls += 1;
        return {
          prefix: `${secret}-${calls}`,
          format(value: string) {
            return `${this.prefix}:${value}`;
          },
          nested: {
            read() {
              return secret;
            },
          },
        };
      },
      () => secret,
    );

    assert.equal(calls, 0);
    assert.equal(lazyAuth.format("hello"), "secret-a-1:hello");
    assert.equal(lazyAuth.format("world"), "secret-a-1:world");
    assert.equal(calls, 1);

    // Changing config key rebuilds instance cleanly.
    secret = "secret-b";
    assert.equal(lazyAuth.format("next"), "secret-b-2:next");
    assert.equal(lazyAuth.nested.read(), "secret-b");
    assert.equal(calls, 2);
  });

  it("surfaces factory errors cleanly when accessed", () => {
    const lazyAuth = createLazyAuth(
      () => {
        throw new Error("NEON_AUTH_BASE_URL missing");
      },
      () => "missing",
    );
    assert.throws(
      () => Reflect.get(lazyAuth, "handler"),
      /NEON_AUTH_BASE_URL missing/,
    );
  });
});
