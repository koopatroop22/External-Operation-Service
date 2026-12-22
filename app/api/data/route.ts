import { NextResponse } from "next/server";
import { unlink } from "node:fs/promises";
import path from "node:path";
import db, { type Account } from "@/lib/db";
import { adminPermissions, getCurrentUser, permissionsFor, requireOwner, requirePermission } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { rankForProgress, ranks } from "@/lib/ranks";

export const runtime = "nodejs";

type UserRow = Account & { points: number; assessments: number; rank: string; votes: number; owo_approved: number };

function getUsers(): UserRow[] {
  const users = db.prepare(`
    SELECT u.id, u.username, u.name, u.role, u.is_owner, u.rank_override, u.created_at,
      COALESCE(SUM(a.total), 0) AS points, COUNT(a.id) AS assessments,
      (SELECT COUNT(*) FROM promotion_votes pv WHERE pv.operator_id = u.id) AS votes, u.owo_approved
    FROM users u LEFT JOIN assessments a ON a.user_id = u.id
    WHERE u.role = 'operator' GROUP BY u.id ORDER BY points DESC, u.name COLLATE NOCASE
  `).all() as UserRow[];

  return users.map((user) => ({ ...user, rank: rankForProgress(user.points, user.rank_override, user.owo_approved) }));
}

function rankForUser(user: UserRow, allUsers: UserRow[]): string {
  return allUsers.find((item) => item.id === user.id)?.rank ?? "ROA";
}

export async function GET() {
  const account = await getCurrentUser();
  if (!account) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const users = getUsers();
  const admin = account.role === "admin";
  const permissions = admin && !account.is_owner ? permissionsFor(account.id) : admin ? adminPermissions.map((item) => item.id) : [];
  const canReadScores = admin && permissions.includes("scores");
  const assessments = db.prepare(`
    SELECT a.id, a.user_id AS userId, a.mission_title AS mission, a.combat, a.support,
      a.communication, a.swimming, a.total, a.assessed_at AS date
    FROM assessments a ${canReadScores ? "" : "WHERE a.user_id = ?"} ORDER BY a.id DESC
  `).all(...(canReadScores ? [] : [account.id]));
  const missionRows = db.prepare(`
    SELECT id, title, location, mission_date AS date, commander, status, description, objectives
    FROM missions ORDER BY mission_date
  `).all();
  const blacklisted = admin && permissions.includes("restricted")
    ? db.prepare("SELECT id, name, reason, record_date AS date, review_date AS review FROM blacklist ORDER BY id DESC").all()
    : [];
  const votes = db.prepare("SELECT operator_id AS operatorId, voter_id AS voterId FROM promotion_votes").all();
  const lore = (db.prepare("SELECT id, title, category, summary, content, updated_at AS updatedAt FROM lore_pages ORDER BY category COLLATE NOCASE, title COLLATE NOCASE").all() as { id: number }[]).map((page) => ({
    ...page,
    attachments: db.prepare("SELECT id, original_name AS name, mime_type AS mimeType, size FROM lore_attachments WHERE lore_page_id = ? ORDER BY id").all(page.id),
  }));
  const adminAccounts = account.is_owner ? (db.prepare("SELECT id, username, name, created_at AS createdAt FROM users WHERE role = 'admin' AND is_owner = 0 ORDER BY name COLLATE NOCASE").all() as { id: number; username: string; name: string; createdAt: string }[]).map((item) => ({ ...item, permissions: permissionsFor(item.id) })) : [];
  const safeUsers = users.map(({ username, ...user }) => ({
    ...user,
    ...(admin ? { username } : {}),
  }));
  return NextResponse.json({
    user: { id: account.id, username: account.username, name: account.name, role: account.role, is_owner: account.is_owner, permissions, rank_override: account.rank_override, created_at: account.created_at },
    users: safeUsers,
    missions: missionRows,
    assessments,
    blacklist: blacklisted,
    votes,
    lore,
    adminAccounts,
    ranks,
    highRankCount: users.filter((u) => ["LT", "OMW", "OWO"].includes(u.rank)).length + commandRankCount(),
  });
}

function commandRankCount(): number {
  return (db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND rank_override = 'LT'").get() as { count: number }).count;
}

export async function POST(request: Request) {
  try {
    const account = await getCurrentUser();
    if (!account) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const body = await request.json();
    switch (body.action) {
      case "add-operator": {
        await requirePermission("operators");
        const username = text(body.username, 3, 32, "Username");
        const name = text(body.name, 2, 60, "Display name");
        const password = text(body.password, 12, 200, "Password");
        const result = db.prepare("INSERT INTO users (username, name, password_hash, role) VALUES (?, ?, ?, 'operator')").run(username, name, hashPassword(password));
        return NextResponse.json({ ok: true, id: result.lastInsertRowid });
      }
      case "create-mission": {
        await requirePermission("missions");
        const status = oneOf(body.status, ["Planned", "Active", "Complete"], "Mission status");
        db.prepare("INSERT INTO missions (title, location, mission_date, commander, status, description, objectives) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
          text(body.title, 2, 100, "Mission title"),
          text(body.location, 2, 100, "Location"),
          date(body.date),
          text(body.commander, 2, 80, "Commander"),
          status,
          text(body.description, 2, 2000, "Briefing"),
          optionalText(body.objectives, 2000),
        );
        return NextResponse.json({ ok: true });
      }
      case "update-mission-status": {
        await requirePermission("missions");
        const status = oneOf(body.status, ["Planned", "Active", "Complete"], "Mission status");
        const result = db.prepare("UPDATE missions SET status = ? WHERE id = ?").run(status, positiveId(body.id));
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "delete-mission": {
        await requirePermission("missions");
        const result = db.prepare("DELETE FROM missions WHERE id = ?").run(positiveId(body.id));
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "assess": {
        await requirePermission("scores");
        const target = positiveId(body.userId);
        const scores = ["combat", "support", "communication", "swimming"].map((key) => integer(body[key], 0, 10, key));
        const missionTitle = text(body.mission, 2, 100, "Mission");
        const missionId = body.missionId ? positiveId(body.missionId) : null;
        const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'operator'").get(target);
        if (!user) return notFound();
        const total = scores.reduce((sum, item) => sum + item, 0);
        db.prepare("INSERT INTO assessments (user_id, mission_id, mission_title, combat, support, communication, swimming, total, assessed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
          target, missionId, missionTitle, ...scores, total, date(body.date),
        );
        return NextResponse.json({ ok: true, total });
      }
      case "add-blacklist": {
        await requirePermission("restricted");
        db.prepare("INSERT INTO blacklist (name, reason, record_date, review_date) VALUES (?, ?, ?, ?)").run(
          text(body.name, 2, 100, "Name"),
          text(body.reason, 3, 2000, "Reason"),
          date(body.date),
          body.review ? date(body.review) : "",
        );
        return NextResponse.json({ ok: true });
      }
      case "create-lore-page": {
        await requirePermission("lore");
        db.prepare("INSERT INTO lore_pages (title, category, summary, content) VALUES (?, ?, ?, ?)").run(
          text(body.title, 2, 100, "Page title"),
          optionalText(body.category || "GENERAL", 40) || "GENERAL",
          optionalText(body.summary, 240),
          text(body.content, 2, 12000, "Page content"),
        );
        return NextResponse.json({ ok: true });
      }
      case "update-lore-page": {
        await requirePermission("lore");
        const result = db.prepare("UPDATE lore_pages SET title = ?, category = ?, summary = ?, content = ?, updated_at = datetime('now') WHERE id = ?").run(
          text(body.title, 2, 100, "Page title"),
          optionalText(body.category || "GENERAL", 40) || "GENERAL",
          optionalText(body.summary, 240),
          text(body.content, 2, 12000, "Page content"),
          positiveId(body.id),
        );
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "delete-lore-page": {
        await requirePermission("lore");
        const pageId = positiveId(body.id);
        const attachments = db.prepare("SELECT stored_name AS storedName FROM lore_attachments WHERE lore_page_id = ?").all(pageId) as { storedName: string }[];
        for (const attachment of attachments) {
          await unlink(path.join(process.cwd(), "data", "lore-attachments", path.basename(attachment.storedName))).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          });
        }
        const result = db.prepare("DELETE FROM lore_pages WHERE id = ?").run(pageId);
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "remove-blacklist": {
        await requirePermission("restricted");
        const result = db.prepare("DELETE FROM blacklist WHERE id = ?").run(positiveId(body.id));
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "set-lt": {
        await requirePermission("ranks");
        const target = positiveId(body.userId);
        const override = body.appoint ? "LT" : null;
        const result = db.prepare("UPDATE users SET rank_override = ? WHERE id = ? AND role = 'operator'").run(override, target);
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "vote-owo": {
        const target = positiveId(body.userId);
        const users = getUsers();
        const voter = users.find((item) => item.id === account.id);
        const candidate = users.find((item) => item.id === target);
        if (!voter || !["LT", "OMW", "OWO"].includes(voter.rank)) {
          return NextResponse.json({ error: "Only current High Ranks may vote on OWO promotion." }, { status: 403 });
        }
        if (!candidate || candidate.points < 650) return NextResponse.json({ error: "This operator is not eligible for OWO consideration." }, { status: 400 });
        db.prepare("INSERT OR IGNORE INTO promotion_votes (operator_id, voter_id) VALUES (?, ?)").run(target, account.id);
        const hrCount = users.filter((item) => ["LT", "OMW", "OWO"].includes(item.rank)).length + commandRankCount();
        const voteCount = (db.prepare("SELECT COUNT(*) AS count FROM promotion_votes WHERE operator_id = ?").get(target) as { count: number }).count;
        if (voteCount >= Math.floor(hrCount / 2) + 1) {
          db.prepare("UPDATE users SET owo_approved = 1 WHERE id = ?").run(target);
        }
        return NextResponse.json({ ok: true });
      }
      case "update-account": {
        const username = text(body.username, 3, 32, "Username");
        const name = text(body.name, 2, 60, "Display name");
        if (account.is_owner && username.toLowerCase() !== account.username.toLowerCase()) {
          return NextResponse.json({ error: "The owner username is fixed by the server configuration." }, { status: 400 });
        }
        const password = body.password ? text(body.password, 12, 200, "Password") : null;
        const query = password
          ? "UPDATE users SET username = ?, name = ?, password_hash = ? WHERE id = ?"
          : "UPDATE users SET username = ?, name = ? WHERE id = ?";
        const params = password
          ? [username, name, hashPassword(password), account.id]
          : [username, name, account.id];
        db.prepare(query).run(...params);
        return NextResponse.json({ ok: true });
      }
      case "add-admin": {
        await requireOwner();
        const username = text(body.username, 3, 32, "Username");
        const name = text(body.name, 2, 60, "Display name");
        const password = text(body.password, 12, 200, "Password");
        const granted = validatedPermissions(body.permissions);
        const result = db.prepare("INSERT INTO users (username, name, password_hash, role, is_owner) VALUES (?, ?, ?, 'admin', 0)").run(username, name, hashPassword(password));
        const insertPermission = db.prepare("INSERT INTO admin_permissions (user_id, permission) VALUES (?, ?)");
        for (const permission of granted) insertPermission.run(Number(result.lastInsertRowid), permission);
        return NextResponse.json({ ok: true });
      }
      case "update-admin-permissions": {
        await requireOwner();
        const id = positiveId(body.id);
        const granted = validatedPermissions(body.permissions);
        const target = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin' AND is_owner = 0").get(id);
        if (!target) return notFound();
        const replace = db.transaction(() => {
          db.prepare("DELETE FROM admin_permissions WHERE user_id = ?").run(id);
          const insertPermission = db.prepare("INSERT INTO admin_permissions (user_id, permission) VALUES (?, ?)");
          for (const permission of granted) insertPermission.run(id, permission);
        });
        replace();
        return NextResponse.json({ ok: true });
      }
      case "remove-admin": {
        await requireOwner();
        const result = db.prepare("DELETE FROM users WHERE id = ? AND role = 'admin' AND is_owner = 0").run(positiveId(body.id));
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      case "remove-operator": {
        await requirePermission("operators");
        const result = db.prepare("DELETE FROM users WHERE id = ? AND role = 'operator'").run(positiveId(body.id));
        if (!result.changes) return notFound();
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: "Unknown data action." }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "You do not have permission to do that." }, { status: 403 });
    }
    if (error instanceof Error && error.message.startsWith("Invalid")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isUniqueConstraint(error)) {
      return NextResponse.json({ error: "That username is already in use." }, { status: 409 });
    }
    console.error("Portal data request failed:", error);
    return NextResponse.json({ error: "Could not complete the requested operation." }, { status: 500 });
  }
}

function notFound() {
  return NextResponse.json({ error: "The requested record was not found." }, { status: 404 });
}
function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Error && error.message.includes("UNIQUE constraint failed");
}
function text(value: unknown, min: number, max: number, label: string): string {
  const result = typeof value === "string" ? value.trim() : "";
  if (result.length < min || result.length > max) throw new Error(`Invalid ${label.toLowerCase()}: use ${min}–${max} characters.`);
  return result;
}
function optionalText(value: unknown, max: number): string {
  const result = typeof value === "string" ? value.trim() : "";
  if (result.length > max) throw new Error(`Invalid objectives: maximum length is ${max} characters.`);
  return result;
}
function integer(value: unknown, min: number, max: number, label: string): number {
  const result = Number(value);
  if (!Number.isInteger(result) || result < min || result > max) throw new Error(`Invalid ${label}: use a whole number from ${min} to ${max}.`);
  return result;
}
function positiveId(value: unknown): number {
  return integer(value, 1, Number.MAX_SAFE_INTEGER, "record ID");
}
function validatedPermissions(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !adminPermissions.some((permission) => permission.id === item))) {
    throw new Error("Invalid administrator permissions.");
  }
  return [...new Set(value as string[])];
}
function date(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error("Invalid date: use YYYY-MM-DD.");
  }
  return value;
}
function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (typeof value !== "string" || !options.includes(value as T)) throw new Error(`Invalid ${label.toLowerCase()}.`);
  return value as T;
}
