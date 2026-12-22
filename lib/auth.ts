import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import db, { type Account } from "@/lib/db";

const COOKIE_NAME = "eos_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;

function secret(): string {
  const value = process.env.EOS_SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error("EOS_SESSION_SECRET must be set to a random value of at least 32 characters.");
  }
  return value;
}

export function assertSessionSecret(): void {
  secret();
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export async function createSession(userId: number): Promise<void> {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `${userId}.${expires}`;
  const jar = await cookies();
  jar.set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

export async function getCurrentUser(): Promise<Account | null> {
  const jar = await cookies();
  const value = jar.get(COOKIE_NAME)?.value;
  if (!value) return null;
  const [idText, expiryText, signature] = value.split(".");
  if (!idText || !expiryText || !signature || Number(expiryText) < Date.now() / 1000) return null;
  const payload = `${idText}.${expiryText}`;
  const expected = Buffer.from(sign(payload));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  const id = Number(idText);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return (db.prepare("SELECT id, username, name, role, is_owner, rank_override, created_at FROM users WHERE id = ?").get(id) as Account | undefined) ?? null;
}

export async function requireAdmin(): Promise<Account> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") throw new Error("FORBIDDEN");
  return user;
}

export type AdminPermission = "lore" | "scores" | "missions" | "operators" | "restricted" | "ranks";
export const adminPermissions: { id: AdminPermission; label: string; description: string }[] = [
  { id: "lore", label: "Lore pages", description: "Create, edit and remove Lore pages." },
  { id: "scores", label: "Scores", description: "Review assessment details and record scores." },
  { id: "missions", label: "Missions", description: "Create missions and update or remove mission records." },
  { id: "operators", label: "Operators", description: "Create and remove operator accounts." },
  { id: "restricted", label: "Restricted records", description: "View and manage blacklist entries." },
  { id: "ranks", label: "Rank appointments", description: "Set or remove Lieutenant appointments." },
];

export function permissionsFor(userId: number): AdminPermission[] {
  return (db.prepare("SELECT permission FROM admin_permissions WHERE user_id = ?").all(userId) as { permission: AdminPermission }[]).map((row) => row.permission);
}

export async function requirePermission(permission: AdminPermission): Promise<Account> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") throw new Error("FORBIDDEN");
  if (user.is_owner || permissionsFor(user.id).includes(permission)) return user;
  throw new Error("FORBIDDEN");
}

export async function requireOwner(): Promise<Account> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.is_owner) throw new Error("FORBIDDEN");
  return user;
}
