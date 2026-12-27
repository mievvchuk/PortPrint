import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import { service } from "../server/service.ts";
import { setTimeout as pause } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
const root = mkdtempSync(join(tmpdir(), "portprint-")),
  key = crypto.randomUUID();
let calls = 0;
const api = service(root, key, async () => {
  calls++;
  await pause(100);
  if (calls === 2) throw Error();
});
const server = api.app.listen(0, "127.0.0.1");
let url: string, id: string, other: string;
before(async () => {
  if (!server.listening) await once(server, "listening");
  url = "http://127.0.0.1:" + (server.address() as any).port + "/api/jobs";
});
after(() => {
  server.close();
  api.close();
  rmSync(root, { recursive: true, force: true });
});
const headers = { authorization: "Bearer " + key, "x-owner": "1" };
test("anonymous", async () => assert.equal((await fetch(url)).status, 401));
test("origin", async () =>
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: { ...headers, origin: "https://example.org" },
      })
    ).status,
    403,
  ));
test("weak key", () => assert.throws(() => service(root, "123")));
const post = (path: string, body?: FormData) =>
  fetch(url + path, { method: "POST", headers, body });
test("empty", async () =>
  assert.equal((await post("", new FormData())).status, 400));
function upload(name: string, data: Uint8Array) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(data)]), name);
  return post("", form);
}
test("unsupported", async () =>
  assert.equal((await upload("bad.exe", Buffer.from("bad"))).status, 422));
test("corrupt", async () =>
  assert.equal((await upload("bad.png", Buffer.from("bad"))).status, 422));
test("png", async () => {
  const b = await sharp({
    create: { width: 32, height: 12, channels: 4, background: "#ff000080" },
  })
    .png()
    .toBuffer();
  const r = await upload("Звіт.png", b);
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.name, "Звіт.png");
  assert.equal(j.state, "pending");
  id = j.id;
});
test("cleanup", () => assert.ok(!existsSync(join(root, id, "source.png"))));
async function sheet(job: string, n: number) {
  const r = await fetch(url + "/" + job + "/" + n, { headers });
  assert.equal(r.status, 200);
  return sharp(Buffer.from(await r.arrayBuffer()));
}
test("sheet", async () => {
  const img = await sheet(id, 1);
  const m = await img.metadata();
  assert.equal(m.width, 1654);
  assert.equal(m.height, 2339);
  assert.deepEqual(
    [
      ...(await img
        .extract({ top: 0, left: 0, width: 1, height: 1 })
        .raw()
        .toBuffer()),
    ],
    [255, 255, 255],
  );
});
test("out of range", async () =>
  assert.equal((await fetch(url + "/" + id + "/2", { headers })).status, 404));
const stranger = { ...headers, "x-owner": "2" };
test("history scope", async () =>
  assert.deepEqual(
    (await (await fetch(url, { headers: stranger })).json()).jobs,
    [],
  ));
test("private sheet", async () =>
  assert.equal(
    (await fetch(url + "/" + id + "/1", { headers: stranger })).status,
    404,
  ));
test("private confirmation", async () =>
  assert.equal(
    (
      await fetch(url + "/" + id + "/print", {
        method: "POST",
        headers: stranger,
      })
    ).status,
    404,
  ));
async function document(n: number) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < n; i++)
    pdf
      .addPage([300, 200])
      .drawRectangle({ width: 300, height: 200, color: rgb(i % 2, 0, 0) });
  return pdf.save();
}
test("PDF", async () => {
  const r = await upload("test.pdf", await document(2));
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.pages, 2);
  other = j.id;
});
test("red second page", async () => {
  const img = await sheet(other, 2);
  const pixel = await img
    .extract({ left: 827, top: 1169, width: 1, height: 1 })
    .raw()
    .toBuffer();
  assert.ok(pixel[0]! > 245 && pixel[1]! < 10);
});
test("oversized PDF", async () =>
  assert.equal((await upload("long.pdf", await document(21))).status, 422));
test("modify and restore A4 photo without changing the original aspect by default", async () => {
  const original = await (await sheet(id, 1)).toBuffer();
  const edit = (m: string) => post("/" + id + "/layout/" + m);
  const pixel = async (x: number, y: number) => [
    ...(await (
      await sheet(id, 1)
    )
      .extract({ left: x, top: y, width: 1, height: 1 })
      .raw()
      .toBuffer()),
  ];
  assert.equal(
    (
      await fetch(url + "/" + id + "/layout/cover", {
        method: "POST",
        headers: stranger,
      })
    ).status,
    404,
  );
  assert.equal((await edit("m191x100")).status, 400);
  assert.equal((await edit("m100x278")).status, 400);
  assert.equal((await edit("unknown")).status, 400);
  assert.equal((await post("/" + other + "/layout/cover")).status, 409);
  assert.equal((await edit("cover")).status, 200);
  assert.ok((await pixel(827, 160))[1] < 170);
  assert.equal((await post("/" + id + "/print?layout=fit")).status, 409);
  assert.equal(
    (await fetch(url + "/" + id + "/1?layout=fit", { headers })).status,
    409,
  );
  assert.equal((await edit("fill")).status, 200);
  assert.equal((await edit("m100x150")).status, 200);
  assert.ok((await pixel(440, 590))[1] < 170);
  assert.ok((await pixel(420, 590))[1] > 245);
  assert.ok((await pixel(827, 570))[1] > 245);
  assert.equal((await edit("m190x277")).status, 200);
  assert.equal((await edit("1x1")).status, 200);
  assert.ok((await pixel(827, 160))[1] > 245);
  assert.equal((await edit("fit")).status, 200);
  assert.deepEqual(await (await sheet(id, 1)).toBuffer(), original);
});
test("no auto print", () => assert.equal(calls, 0));
test("duplicate", async () => {
  const responses = await Promise.all([
    post("/" + id + "/print"),
    post("/" + id + "/print"),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  await pause(160);
  assert.equal(calls, 1);
  assert.ok(!existsSync(join(root, id, "photo.png")));
  assert.equal((await post("/" + id + "/layout/cover")).status, 409);
});
test("uncertain", async () => {
  await post("/" + other + "/print");
  await pause(180);
  const j = (await (await fetch(url, { headers })).json()).jobs[0];
  assert.equal(j.state, "unknown");
  assert.equal((await post("/" + other + "/print")).status, 409);
});
test("cancel", async () => {
  const j = await (await upload("a.pdf", await document(1))).json();
  assert.equal((await post("/" + j.id + "/cancel")).status, 200);
  assert.ok(!existsSync(join(root, j.id)));
});
test("restart", () => {
  const dir = join(root, "restart");
  service(dir, key).close();
  const db = new DatabaseSync(join(dir, "history.sqlite"));
  db.exec("INSERT INTO jobs VALUES('id','file','web',1,0,'sending',NULL)");
  const next = service(dir, key);
  assert.equal(db.prepare("select state from jobs").get()?.state, "unknown");
  next.close();
  db.close();
});
