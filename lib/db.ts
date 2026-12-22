import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "@/lib/password";

export type Account = {
  id: number;
  username: string;
  name: string;
  role: "admin" | "operator";
  is_owner: number;
  rank_override: string | null;
  created_at: string;
};

const databaseFile = path.basename(process.env.EOS_DATABASE_FILE || "eos.sqlite");
const databasePath = path.join(process.cwd(), "data", databaseFile);
mkdirSync(path.dirname(databasePath), { recursive: true });

const globalForDb = globalThis as typeof globalThis & { eosDb?: Database.Database };
const db = globalForDb.eosDb ?? new Database(databasePath);
if (process.env.NODE_ENV !== "production") globalForDb.eosDb = db;

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'operator')),
    is_owner INTEGER NOT NULL DEFAULT 0,
    rank_override TEXT,
    owo_approved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS missions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    location TEXT NOT NULL,
    mission_date TEXT NOT NULL,
    commander TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Planned', 'Active', 'Complete')),
    description TEXT NOT NULL,
    objectives TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mission_id INTEGER REFERENCES missions(id) ON DELETE SET NULL,
    mission_title TEXT NOT NULL,
    combat INTEGER NOT NULL CHECK (combat BETWEEN 0 AND 10),
    support INTEGER NOT NULL CHECK (support BETWEEN 0 AND 10),
    communication INTEGER NOT NULL CHECK (communication BETWEEN 0 AND 10),
    swimming INTEGER NOT NULL CHECK (swimming BETWEEN 0 AND 10),
    total INTEGER NOT NULL CHECK (total BETWEEN 0 AND 40),
    assessed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS blacklist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    reason TEXT NOT NULL,
    record_date TEXT NOT NULL,
    review_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS promotion_votes (
    operator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    voter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (operator_id, voter_id)
  );
  CREATE TABLE IF NOT EXISTS lore_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'GENERAL',
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS admin_permissions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL CHECK (permission IN ('lore', 'scores', 'missions', 'operators', 'restricted', 'ranks')),
    PRIMARY KEY (user_id, permission)
  );
  CREATE TABLE IF NOT EXISTS lore_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lore_page_id INTEGER NOT NULL REFERENCES lore_pages(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
const accountColumns = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
if (!accountColumns.some((column) => column.name === "is_owner")) db.exec("ALTER TABLE users ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0");
const userColumns = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
if (!userColumns.some((column) => column.name === "owo_approved")) {
  db.exec("ALTER TABLE users ADD COLUMN owo_approved INTEGER NOT NULL DEFAULT 0");
}

const adminCount = (db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as { count: number }).count;
const configuredUsername = process.env.EOS_ADMIN_USERNAME?.trim();
const configuredPassword = process.env.EOS_ADMIN_PASSWORD;
const configuredAdminName = process.env.EOS_ADMIN_NAME?.trim() || "EOS Administrator";
if (adminCount === 0 && configuredUsername && configuredPassword) {
  if (configuredPassword.length < 12 || configuredPassword.length > 200) {
    throw new Error("EOS_ADMIN_PASSWORD must contain 12–200 characters.");
  }
  if (!process.env.EOS_SESSION_SECRET || process.env.EOS_SESSION_SECRET.length < 32) {
    throw new Error("EOS_SESSION_SECRET must be set to a random value of at least 32 characters.");
  }
  db.prepare("INSERT INTO users (username, name, password_hash, role, is_owner) VALUES (?, ?, ?, 'admin', 1)").run(
    configuredUsername,
    configuredAdminName,
    hashPassword(configuredPassword),
  );
}
if (configuredUsername) {
  db.prepare("UPDATE users SET is_owner = 1 WHERE username = ? COLLATE NOCASE AND role = 'admin'").run(configuredUsername);
}

db.prepare(`
  INSERT INTO missions (title, location, mission_date, commander, status, description, objectives)
  SELECT ?, ?, ?, ?, ?, ?, ?
  WHERE NOT EXISTS (SELECT 1 FROM missions)
`).run(
  "Operation: Iron Veil",
  "Dorset, UK",
  "2026-12-28",
  "EOS Command",
  "Planned",
  "Reconnaissance, hostage recovery and intelligence retrieval. Recover researchers, classified files and biological samples, then extract to FOB Echo.",
  "Recon the site\nRecover hostages and research assets\nExtract to FOB Echo",
);

export default db;
