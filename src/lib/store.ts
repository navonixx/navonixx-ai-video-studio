import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Firestore } from "@google-cloud/firestore";

/** Small document store: a Firestore database of its own on Google Cloud, a SQLite file on your own computer. */
/** `temp` documents carry `until`; they are removed after that moment. */
export type Collection = "videos" | "spend" | "temp" | "people" | "stats";
export const isCloud = () => Boolean(process.env.FIRESTORE_DATABASE);
export const dataDir = () => path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || ".data");
const g = globalThis as unknown as { __fs?: Firestore; __db?: DatabaseSync };

async function firestore() {
  if (!g.__fs) {
    const { Firestore } = await import("@google-cloud/firestore");
    g.__fs = new Firestore({ databaseId: process.env.FIRESTORE_DATABASE, ignoreUndefinedProperties: true });
  }
  return g.__fs;
}
async function sqlite() {
  if (!g.__db) {
    const { DatabaseSync } = await import("node:sqlite");
    fs.mkdirSync(dataDir(), { recursive: true });
    g.__db = new DatabaseSync(path.join(dataDir(), "studio.db"), { timeout: 10_000 });
    g.__db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS docs (col TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY (col, id))");
  }
  return g.__db;
}

export async function get<T>(col: Collection, id: string): Promise<T | null> {
  if (isCloud()) return ((await (await firestore()).collection(col).doc(id).get()).data() as T | undefined) ?? null;
  const row = (await sqlite()).prepare("SELECT body FROM docs WHERE col = ? AND id = ?").get(col, id);
  return row ? (JSON.parse(String(row.body)) as T) : null;
}

/** Newest first by `createdAt`. */
export async function newest<T extends { createdAt: string }>(col: Collection, limit: number): Promise<T[]> {
  if (isCloud()) return (await (await firestore()).collection(col).orderBy("createdAt", "desc").limit(limit).get()).docs.map((d) => d.data() as T);
  const rows = (await sqlite()).prepare("SELECT body FROM docs WHERE col = ?").all(col).map((r) => JSON.parse(String(r.body)) as T);
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

export async function where<T>(col: Collection, field: string, value: string, limit: number): Promise<T[]> {
  if (isCloud()) return (await (await firestore()).collection(col).where(field, "==", value).limit(limit).get()).docs.map((d) => d.data() as T);
  return (await sqlite()).prepare("SELECT body FROM docs WHERE col = ? AND json_extract(body, '$.' || ?) = ? LIMIT ?").all(col, field, value, limit).map((r) => JSON.parse(String(r.body)) as T);
}
/** Ids of documents whose `field` (a time) has passed. Documents without the field are never included. */
export async function passed(col: Collection, field: string, limit: number): Promise<string[]> {
  const now = new Date().toISOString();
  if (isCloud()) return (await (await firestore()).collection(col).where(field, "<", now).limit(limit).get()).docs.map((d) => d.id);
  return (await sqlite()).prepare("SELECT id FROM docs WHERE col = ? AND json_extract(body, '$.' || ?) < ? LIMIT ?").all(col, field, now, limit).map((r) => String(r.id));
}

/** Atomically replaces one document. `fn` must be pure (it may run again); null deletes, throwing changes nothing. */
export async function change<T>(col: Collection, id: string, fn: (old: T | null) => T | null): Promise<T | null> {
  if (isCloud()) {
    const f = await firestore();
    const ref = f.collection(col).doc(id);
    return f.runTransaction(async (tx) => {
      const next = fn(((await tx.get(ref)).data() as T | undefined) ?? null);
      if (next === null) tx.delete(ref);
      else tx.set(ref, next as Record<string, unknown>);
      return next;
    });
  }
  const db = await sqlite();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("SELECT body FROM docs WHERE col = ? AND id = ?").get(col, id);
    const next = fn(row ? (JSON.parse(String(row.body)) as T) : null);
    if (next === null) db.prepare("DELETE FROM docs WHERE col = ? AND id = ?").run(col, id);
    else db.prepare("INSERT OR REPLACE INTO docs VALUES (?, ?, ?)").run(col, id, JSON.stringify(next));
    db.exec("COMMIT");
    return next;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Counts one use of `key` and says whether it stays within `max` per `ms`. */
export async function allow(key: string, max: number, ms: number): Promise<boolean> {
  const now = new Date();
  let ok = true;
  await change<{ n: number; until: string }>("temp", key, (old) => {
    const next = old && old.until > now.toISOString() ? { ...old, n: old.n + 1 } : { n: 1, until: new Date(now.getTime() + ms).toISOString() };
    ok = next.n <= max;
    return ok || max === Infinity ? next : old;
  });
  return ok;
}
