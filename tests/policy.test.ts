import test from "node:test";
import assert from "node:assert/strict";
import {
  fit,
  count,
  format,
  pageIndex,
  change,
  width,
  height,
  margin,
} from "../server/policy.ts";
test("wide", () => {
  const a = fit(1600, 900);
  assert.equal(a.x, margin);
  assert.equal(2 * a.y + a.scale * 900, height);
});
test("portrait", () => {
  const a = fit(500, 2000);
  assert.equal(a.y, margin);
  assert.equal(2 * a.x + a.scale * 500, width);
});
test("invalid size", () => {
  for (const w of [0, -3, Infinity, NaN]) assert.throws(() => fit(w, 100));
});
test("multiple dots", () => assert.equal(format("архів.2025.PDF"), "pdf"));
test("bad extension", () => {
  for (const s of ["pdf", "x.pdf.exe", "x.docm", "x.svg", "x."])
    assert.throws(() => format(s));
});
test("limits", () => {
  for (const n of [1, 20]) assert.equal(count(n), n);
  for (const n of [0, 21, 1.2]) assert.throws(() => count(n));
});
test("paths", () => {
  for (const n of ["../1", "1.0", "01", "-1", "0", "5"])
    assert.equal(pageIndex(n, 4), 0);
  assert.equal(pageIndex("4", 4), 4);
});
test("confirmation", () => {
  assert.equal(change("pending", "print"), "queued");
  assert.equal(change("pending", "send"), null);
});
test("cancel", () => {
  assert.equal(change("queued", "cancel"), "cancelled");
  assert.equal(change("sending", "cancel"), null);
});
test("replay", () => {
  for (const s of [
    "sent",
    "unknown",
    "cancelled",
    "simulated",
    "queued",
    "sending",
  ] as const)
    assert.equal(change(s, "print"), null);
});
