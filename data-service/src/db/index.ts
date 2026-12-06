import Database from "better-sqlite3";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type DB = Database.Database;

const here = import.meta.dirname;

export function openDb(path: string): DB {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(readFileSync(resolve(here, "schema.sql"), "utf8"));
  db.exec(readFileSync(resolve(here, "guards.sqlite.sql"), "utf8"));
  return db;
}
