import sharp from "sharp";
import { width, height, margin } from "./policy.ts";
import { join } from "node:path";
const w = width - margin * 2,
  h = height - margin * 2;
export function frame(mode: string) {
  if (["fit", "cover", "fill"].includes(mode))
    return {
      width: w,
      height: h,
      fit:
        mode === "fit"
          ? ("contain" as const)
          : mode === "fill"
            ? ("fill" as const)
            : ("cover" as const),
    };
  const mm = /^m([1-9]\d{0,2})x([1-9]\d{0,2})$/.exec(mode);
  if (mm) {
    const x = Math.round((+mm[1] * width) / 210),
      y = Math.round((+mm[2] * height) / 297);
    if (x > w || y > h) return null;
    return { width: x, height: y, fit: "cover" as const };
  }
  if (!["1x1", "2x3", "3x4", "4x5", "3x2", "4x3", "16x9"].includes(mode))
    return null;
  const [x, y] = mode.split("x").map(Number),
    scale = Math.min(w / x, h / y);
  return {
    width: Math.round(x * scale),
    height: Math.round(y * scale),
    fit: "cover" as const,
  };
}
export async function renderPhoto(dir: string, mode: string) {
  const box = frame(mode);
  if (!box) throw Error("layout");
  const left = Math.floor((width - box.width) / 2),
    top = Math.floor((height - box.height) / 2);
  return sharp(join(dir, "photo.png"))
    .resize({ ...box, position: "centre", background: "white" })
    .extend({
      left,
      top,
      right: width - left - box.width,
      bottom: height - top - box.height,
      background: "white",
    })
    .jpeg({ quality: 96, chromaSubsampling: "4:4:4" })
    .toBuffer();
}
