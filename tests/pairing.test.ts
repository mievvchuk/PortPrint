import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";
import express from "express";
import { pairing } from "../server/pairing.ts";
import { service } from "../server/service.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function harness(app: express.Express) {
  const server = app.listen(0, "127.0.0.1");
  if (!server.listening) await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("address");
  const url = "http://127.0.0.1:" + address.port + "/api/pairing";
  const call = (path: string, sender?: string, body?: string, key?: string) =>
    fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      body,
      headers: {
        ...(sender ? { "X-Owner": sender } : {}),
        ...(key ? { authorization: "Bearer " + key } : {}),
      },
    });
  return { call, close: () => server.close() };
}

test("pairing requires local admin credentials and never returns a code to a sender", async () => {
  const root = mkdtempSync(join(tmpdir(), "pair-"));
  const key = crypto.randomUUID();
  const api = service(root, key);
  const { call, close } = await harness(api.app);
  try {
    assert.equal((await call("", undefined, "")).status, 401);
    assert.equal((await call("", "55", "", key)).status, 403);
    assert.equal((await call("/claim", "55", "123456")).status, 401);
    const { code } = await (await call("", undefined, "", key)).json();
    assert.match(code, /^[1-9]\d{5}$/);
    assert.equal((await call("/claim", "-123", code, key)).status, 400);
    assert.equal((await call("/claim", "55", code, key)).status, 204);
    assert.equal((await call("/access", "55", undefined, key)).status, 204);
  } finally {
    close();
    api.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("expiry, rotation, failed guesses and single consumption", async () => {
  let now = 0;
  const db = new DatabaseSync(":memory:");
  const state = pairing(db, "1", () => now);
  const { call, close } = await harness(
    express().use("/api/pairing", state.router),
  );
  const issue = async () => (await (await call("", undefined, "")).json()).code;
  const claim = async (code: string, id = "123") =>
    (await call("/claim", id, code)).status;
  try {
    const expired = await issue();
    now += 600000;
    assert.equal(await claim(expired), 403);
    const old = await issue(),
      fresh = await issue();
    assert.equal(await claim(old), 403);
    for (let i = 0; i < 4; i++) assert.equal(await claim("000000"), 403);
    assert.equal(await claim(fresh), 403);
    const valid = await issue();
    assert.deepEqual(
      (await Promise.all([claim(valid), claim(valid, "456")])).sort(),
      [204, 403],
    );
    assert.equal(await claim(valid), 403);
    assert.equal(state.activeId(), undefined);
  } finally {
    close();
    db.close();
  }
});

test("persistent grants are isolated by bot and pending codes die at restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "persist-"));
  const file = join(root, "data.sqlite");
  let code = "";
  try {
    for (const bot of ["91", "92", "91"]) {
      const db = new DatabaseSync(file);
      const { call, close } = await harness(
        express().use("/api/pairing", pairing(db, bot).router),
      );
      try {
        if (!code) {
          const first = await (await call("", undefined, "")).json();
          assert.equal((await call("/claim", "123", first.code)).status, 204);
          code = (await (await call("", undefined, "")).json()).code;
        } else {
          assert.equal((await call("/claim", "456", code)).status, 403);
          assert.equal(
            (await call("/access", "123")).status,
            bot === "91" ? 204 : 403,
          );
        }
      } finally {
        close();
        db.close();
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
