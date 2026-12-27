import { frame, renderPhoto } from "./photo.ts";
import { pairing } from "./pairing.ts";
import express from "express";
import multer from "multer";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join } from "node:path";
import {
  existsSync,
  renameSync,
  mkdirSync,
  rmSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import {
  count,
  format,
  change,
  pageIndex,
  type Job,
  type State,
} from "./policy.ts";
const run = promisify(execFile);
export const printer = process.env.PRINTER_NAME || "EPSON L3100 Series";
export const live = process.env.PRINT_MODE === "live";
async function dispatch(dir: string, pages: number) {
  if (live)
    await run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        resolve("scripts/print.ps1"),
        dir,
        String(pages),
        printer,
      ],
      { windowsHide: true, timeout: 180000 },
    );
}
async function prepare(dir: string, name: string, bytes: Buffer) {
  const ext = format(name);
  mkdirSync(dir);
  writeFileSync(join(dir, "source." + ext), bytes);
  const { BOT_TOKEN, APP_KEY, ...env } = process.env;
  await run(
    process.execPath,
    ["--max-old-space-size=512", "server/render.ts", dir, ext],
    { timeout: 90000, windowsHide: true, env },
  );
  const files = readdirSync(dir);
  for (const f of files)
    if (f !== "photo.png" && !/^\d+\.jpg$/.test(f))
      rmSync(join(dir, f), { recursive: true, force: true });
  return count(readdirSync(dir).filter((f) => f.endsWith(".jpg")).length);
}
export function service(root: string, key: string, send = dispatch) {
  if (key.length < 24) throw Error("APP_KEY too short");
  mkdirSync(root, { recursive: true });
  const db = new DatabaseSync(join(root, "history.sqlite"));
  db.exec(
    "CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,name TEXT,owner TEXT,pages INTEGER,created INTEGER,state TEXT)",
  );
  if (
    !db
      .prepare("PRAGMA table_info(jobs)")
      .all()
      .some((c) => c.name === "layout")
  )
    db.exec("ALTER TABLE jobs ADD COLUMN layout TEXT");
  const editing = new Set<string>();
  const list = () =>
    db
      .prepare("SELECT * FROM jobs ORDER BY rowid DESC")
      .all() as unknown as Job[];
  const folder = (id: string) => resolve(root, id);
  db.exec(
    "UPDATE jobs SET state='unknown' WHERE state IN ('sending','queued')",
  );
  const update = (id: string, state: State) =>
    db.prepare("UPDATE jobs SET state=? WHERE id=?").run(state, id);
  let busy = false;
  async function pump() {
    if (busy) return;
    const job = db
      .prepare("SELECT * FROM jobs WHERE state='queued' ORDER BY rowid LIMIT 1")
      .get() as unknown as Job;
    if (!job) return;
    busy = true;
    update(job.id, "sending");
    try {
      await send(folder(job.id), job.pages);
      update(job.id, live ? "sent" : "simulated");
    } catch {
      update(job.id, "unknown");
    } finally {
      busy = false;
      setImmediate(pump);
    }
  }
  function prune() {
    for (const j of list()) {
      if (
        editing.has(j.id) ||
        Date.now() - j.created < 86400000 ||
        ["queued", "sending"].includes(j.state)
      )
        continue;
      if (j.state === "pending") update(j.id, "cancelled");
      rmSync(folder(j.id), { recursive: true, force: true });
    }
  }
  const timer = setInterval(prune, 3600000);
  timer.unref();
  const app = express();
  app.use((req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.get("origin") && req.get("origin") !== "http://" + req.get("host"))
      return res.sendStatus(403);
    next();
  });
  app.use(express.static("dist"));
  app.use("/api", (req, res, next) => {
    if (req.get("authorization") !== "Bearer " + key)
      return res.sendStatus(401);
    next();
  });
  const link = pairing(db, process.env.PORTPRINT_BOT_ID || "local");
  app.use("/api/pairing", link.router);
  app.get("/api/jobs", (req, res) => {
    const owner = req.get("x-owner");
    res.json({
      printer,
      pairingId: owner ? undefined : link.activeId(),
      live,
      jobs: list().filter((j) => !owner || owner === j.owner),
    });
  });
  const upload = multer({
    limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 },
  });
  let converting = false;
  app.post("/api/jobs", upload.single("file"), async (req, res) => {
    if (converting) return res.sendStatus(429);
    if (!req.file?.size) return res.sendStatus(400);
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const id = randomUUID();
    converting = true;
    try {
      const pages = await prepare(folder(id), name, req.file.buffer);
      const job: Job = {
        id,
        name,
        owner: req.get("x-owner") || "web",
        pages,
        created: Date.now(),
        state: "pending",
        layout: existsSync(join(folder(id), "photo.png")) ? "fit" : null,
      };
      db.prepare(
        "INSERT INTO jobs(id,name,owner,pages,created,state,layout) VALUES(?,?,?,?,?,?,?)",
      ).run(
        id,
        name,
        job.owner,
        pages,
        job.created,
        job.state,
        job.layout ?? null,
      );
      res.status(201).json(job);
    } catch {
      rmSync(folder(id), { recursive: true, force: true });
      res.sendStatus(422);
    } finally {
      converting = false;
    }
  });
  app.param("id", (req, res, next, id) => {
    const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
    if (!job || (req.get("x-owner") && req.get("x-owner") !== job.owner))
      return res.sendStatus(404);
    res.locals.job = job;
    next();
  });
  app.get("/api/jobs/:id/:page", (req, res) => {
    const j: Job = res.locals.job;
    if (req.query.layout !== undefined && req.query.layout !== j.layout)
      return res.sendStatus(409);
    const n = pageIndex(req.params.page, j.pages);
    if (!n) return res.sendStatus(404);
    res.sendFile(join(folder(j.id), n + ".jpg"));
  });
  app.post("/api/jobs/:id/layout/:mode", async (req, res) => {
    const j: Job = res.locals.job;
    const mode = req.params.mode;
    if (!frame(mode)) return res.sendStatus(400);
    if (!j.layout || j.state !== "pending" || editing.has(j.id))
      return res.sendStatus(409);
    if (j.layout === mode) return res.json(j);
    editing.add(j.id);
    const dir = folder(j.id),
      tmp = join(dir, "next.jpg");
    try {
      const bytes = await renderPhoto(dir, mode);
      writeFileSync(tmp, bytes);
      renameSync(tmp, join(dir, "1.jpg"));
      db.prepare("UPDATE jobs SET layout=? WHERE id=?").run(mode, j.id);
      res.json({ ...j, layout: mode });
    } finally {
      editing.delete(j.id);
      rmSync(tmp, { force: true });
    }
  });
  app.post("/api/jobs/:id/:action", (req, res) => {
    const j: Job = res.locals.job;
    const state = change(j.state, req.params.action);
    if (!state || editing.has(j.id)) return res.sendStatus(409);
    if (state === "queued" && j.layout) {
      if ((req.query.layout ?? "fit") !== j.layout) return res.sendStatus(409);
      rmSync(join(folder(j.id), "photo.png"), { force: true });
    }
    update(j.id, state);
    if (state === "cancelled")
      rmSync(folder(j.id), { recursive: true, force: true });
    res.json({ ...j, state });
    setImmediate(pump);
  });
  const errors: express.ErrorRequestHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.sendStatus(
      err instanceof multer.MulterError ? 413 : err.status === 404 ? 404 : 500,
    );
  };
  app.use(errors);
  return {
    app,
    start() {
      prune();
      void pump();
    },
    close() {
      clearInterval(timer);
      db.close();
    },
  };
}
