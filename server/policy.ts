export const width = 1654,
  height = 2339,
  margin = 79;
export function fit(w: number, h: number) {
  if (!Number.isFinite(w + h) || Math.min(w, h) <= 0) throw Error("dimensions");
  const scale = Math.min((width - 2 * margin) / w, (height - 2 * margin) / h);
  return { scale, x: (width - w * scale) / 2, y: (height - h * scale) / 2 };
}
export const office = [
  "docx",
  "xlsx",
  "pptx",
  "odt",
  "ods",
  "odp",
  "rtf",
  "txt",
];
export function format(name: string) {
  const ext = name.toLowerCase().split(".").pop()!;
  if (
    !name.includes(".") ||
    ![...office, "pdf", "png", "jpg", "jpeg", "webp"].includes(ext)
  )
    throw Error("format");
  return ext;
}
export function count(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 20) throw Error("pages");
  return n;
}
export type State =
  | "pending"
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "cancelled"
  | "simulated"
  | "unknown";
export type Job = {
  id: string;
  name: string;
  owner: string;
  pages: number;
  created: number;
  state: State;
  layout?: string | null;
};
export function change(state: State, action: string): State | null {
  if (state === "pending" && action === "print") return "queued";
  if (["pending", "queued"].includes(state) && action === "cancel")
    return "cancelled";
  return null;
}
export function pageIndex(s: string, max: number) {
  return /^[1-9]\d?$/.test(s) && Number(s) <= max ? Number(s) : 0;
}
