import { createCanvas } from "@napi-rs/canvas";
import { renderPhoto } from "./photo.ts";
import sharp from "sharp";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { width, height, fit, count, office } from "./policy.ts";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
function sheet() {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  return canvas;
}
function save(canvas: ReturnType<typeof sheet>, dir: string, n: number) {
  writeFileSync(join(dir, n + ".jpg"), canvas.toBuffer("image/jpeg", 96));
}
async function photo(data: Buffer, dir: string) {
  const source = sharp(data, { limitInputPixels: 50000000 });
  if (!["jpeg", "png", "webp"].includes((await source.metadata()).format ?? ""))
    throw Error("image");
  // Keep one bounded, orientation-corrected working copy without EXIF data.
  await source
    .rotate()
    .resize(3200, 3200, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "white" })
    .png()
    .toFile(join(dir, "photo.png"));
  writeFileSync(join(dir, "1.jpg"), await renderPhoto(dir, "fit"));
}
async function pdf(data: Buffer, dir: string) {
  const base = resolve("node_modules/pdfjs-dist") + "/";
  const task = getDocument({
    data: new Uint8Array(data),
    maxImageSize: 50000000,
    standardFontDataUrl: base + "standard_fonts/",
    cMapUrl: base + "cmaps/",
    cMapPacked: true,
    wasmUrl: base + "wasm/",
    stopAtErrors: true,
  });
  const doc = await task.promise;
  try {
    for (let i = 1; i <= count(doc.numPages); i++)
      await renderPage(await doc.getPage(i), dir, i);
  } finally {
    await task.destroy();
  }
}
async function renderPage(
  page: import("pdfjs-dist").PDFPageProxy,
  dir: string,
  i: number,
) {
  const v = page.getViewport({ scale: 1 });
  const { scale, x, y } = fit(v.width, v.height);
  const viewport = page.getViewport({ scale, offsetX: x, offsetY: y });
  const canvas = sheet();
  const ctx = canvas.getContext("2d");
  ctx.beginPath();
  ctx.rect(x, y, width - 2 * x, height - 2 * y);
  ctx.clip();
  await page.render({
    canvas: null,
    canvasContext: ctx as unknown as CanvasRenderingContext2D,
    viewport,
  }).promise;
  save(canvas, dir, i);
  page.cleanup();
}
function convert(dir: string, ext: string) {
  execFileSync(
    process.env.OFFICE || "C:/Program Files/LibreOffice/program/soffice.com",
    [
      "-env:UserInstallation=" + pathToFileURL(join(dir, "profile")).href,
      "--headless",
      "--convert-to",
      "pdf",
      "--outdir",
      dir,
      join(dir, "source." + ext),
    ],
    { timeout: 45000, windowsHide: true },
  );
  return readFileSync(join(dir, "source.pdf"));
}
const [, , dir, ext] = process.argv;
const data = office.includes(ext)
  ? convert(dir!, ext!)
  : readFileSync(join(dir!, "source." + ext));
if (office.includes(ext!) || ext === "pdf") await pdf(data, dir!);
else await photo(data, dir!);
