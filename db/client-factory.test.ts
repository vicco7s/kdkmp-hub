import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLazyNeonDb } from "./client-factory.ts";

describe("createLazyNeonDb", () => {
  it("does not read connection string or construct drivers on creation", () => {
    let readCount = 0;
    let httpCreated = 0;
    let wsCreated = 0;

    createLazyNeonDb({
      getConnectionString: () => {
        readCount += 1;
        return "postgres://example/db";
      },
      createHttpDb: () => {
        httpCreated += 1;
        return {
          select: () => "ok",
          transaction: async () => "tx",
        };
      },
      createWsPool: () => {
        wsCreated += 1;
        return { end: async () => {} };
      },
      createWsDb: () => ({
        transaction: async (cb) => cb({ kind: "ws-tx" }),
      }),
    });

    assert.equal(readCount, 0);
    assert.equal(httpCreated, 0);
    assert.equal(wsCreated, 0);
  });

  it("routes non-transaction properties to httpDb using current connection string", () => {
    let currentUrl = "postgres://first/db";
    const seenUrls: string[] = [];

    const db = createLazyNeonDb({
      getConnectionString: () => currentUrl,
      createHttpDb: (url) => {
        seenUrls.push(url);
        return {
          select: () => `from:${url}`,
          transaction: async () => "unused",
        };
      },
      createWsPool: () => ({ end: async () => {} }),
      createWsDb: () => ({
        transaction: async (cb) => cb({ kind: "ws-tx" }),
      }),
    });

    assert.equal(db.select(), "from:postgres://first/db");
    // Same URL should reuse the stateless HTTP wrapper.
    assert.equal(db.select(), "from:postgres://first/db");
    assert.equal(seenUrls.length, 1);

    // Changing URL refreshes the HTTP wrapper safely.
    currentUrl = "postgres://second/db";
    assert.equal(db.select(), "from:postgres://second/db");
    assert.deepEqual(seenUrls, ["postgres://first/db", "postgres://second/db"]);
  });

  it("throws a clear error when DATABASE_URL is missing on query or transaction", async () => {
    const db = createLazyNeonDb({
      getConnectionString: () => "   ",
      createHttpDb: () => ({
        select: () => "ok",
        transaction: async () => "tx",
      }),
      createWsPool: () => ({ end: async () => {} }),
      createWsDb: () => ({
        transaction: async (cb) => cb({ kind: "ws-tx" }),
      }),
    });

    assert.throws(() => db.select(), /DATABASE_URL/);
    await assert.rejects(() => db.transaction(async () => "x"), /DATABASE_URL/);
  });

  it("creates an ephemeral WebSocket pool per transaction and always ends it on success", async () => {
    let wsCreated = 0;
    let endCount = 0;
    const txValues: unknown[] = [];

    const db = createLazyNeonDb({
      getConnectionString: () => "postgres://tx/db",
      createHttpDb: () => ({
        select: () => "http",
        transaction: async () => {
          throw new Error("HTTP driver must not execute transactions");
        },
      }),
      createWsPool: (url) => {
        wsCreated += 1;
        assert.equal(url, "postgres://tx/db");
        return {
          end: async () => {
            endCount += 1;
          },
        };
      },
      createWsDb: () => ({
        transaction: async (cb) => cb({ txNumber: wsCreated }),
      }),
    });

    const first = await db.transaction(async (tx) => {
      txValues.push(tx);
      return "done-1";
    });
    const second = await db.transaction(async (tx) => {
      txValues.push(tx);
      return "done-2";
    });

    assert.equal(first, "done-1");
    assert.equal(second, "done-2");
    assert.equal(wsCreated, 2);
    assert.equal(endCount, 2);
    assert.deepEqual(txValues, [{ txNumber: 1 }, { txNumber: 2 }]);
  });

  it("always ends the ephemeral WebSocket pool when a transaction throws", async () => {
    let endCount = 0;
    const boom = new Error("tx failed");

    const db = createLazyNeonDb({
      getConnectionString: () => "postgres://tx/db",
      createHttpDb: () => ({
        select: () => "http",
        transaction: async () => "unused",
      }),
      createWsPool: () => ({
        end: async () => {
          endCount += 1;
        },
      }),
      createWsDb: () => ({
        transaction: async (cb) => cb({ kind: "ws-tx" }),
      }),
    });

    await assert.rejects(
      () =>
        db.transaction(async () => {
          throw boom;
        }),
      (err) => err === boom,
    );
    assert.equal(endCount, 1);
  });
});
