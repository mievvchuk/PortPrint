import { randomInt, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import express from "express";

// The code is transient. Only the resulting grant survives a restart.
export function pairing(db: DatabaseSync, bot: string, now = Date.now) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS paired_users(bot TEXT NOT NULL, sender TEXT NOT NULL, PRIMARY KEY(bot,sender))",
  );
  const check = db.prepare(
    "SELECT 1 FROM paired_users WHERE bot=? AND sender=?",
  );
  const grant = db.prepare(
    "INSERT OR IGNORE INTO paired_users(bot,sender) VALUES(?,?)",
  );
  let pending:
    | { code: string; id: string; expires: number; remaining: number }
    | undefined;
  function active() {
    if (pending && now() >= pending.expires) pending = undefined;
    return pending;
  }
  const router = express.Router();
  router.post("/", (req, res) => {
    if (req.get("x-owner")) return res.sendStatus(403);
    let code: string;
    do {
      code = randomInt(100000, 1000000).toString();
    } while (code === pending?.code);
    pending = { code, id: randomUUID(), expires: now() + 600000, remaining: 5 };
    res.json({ code, id: pending.id, expires: pending.expires });
  });
  router.use((req, res, next) => {
    const sender = req.get("x-owner") ?? "";
    if (!/^[1-9]\d{0,15}$/.test(sender)) return res.sendStatus(400);
    res.locals.sender = sender;
    next();
  });
  router.get("/access", (_req, res) =>
    res.sendStatus(check.get(bot, res.locals.sender) ? 204 : 403),
  );
  router.post("/claim", express.text({ limit: 32 }), (req, res) => {
    const entry = active();
    if (!entry || entry.code !== req.body) {
      if (entry && --entry.remaining <= 0) pending = undefined;
      return res.sendStatus(403);
    }
    // Synchronous SQLite write and consumption cannot interleave with another claim.
    grant.run(bot, res.locals.sender);
    pending = undefined;
    res.sendStatus(204);
  });
  return { router, activeId: () => active()?.id };
}
