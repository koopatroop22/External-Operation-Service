import { NextResponse } from "next/server";
import db from "@/lib/db";
import { assertSessionSecret, clearSession, createSession, getCurrentUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function GET() {
  const accountCount = (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count;
  return NextResponse.json({ needsSetup: accountCount === 0, user: await getCurrentUser() });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (body.action === "logout") {
      await clearSession();
      return NextResponse.json({ ok: true });
    }

    if (body.action === "setup") {
      const count = (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count;
      if (count !== 0) return NextResponse.json({ error: "Command has already been initialized." }, { status: 409 });
      assertSessionSecret();
      const username = validText(body.username, 3, 32, "Username");
      const name = validText(body.name, 2, 60, "Display name");
      const password = validPassword(body.password);
      const id = Number(db.prepare("INSERT INTO users (username, name, password_hash, role, is_owner) VALUES (?, ?, ?, 'admin', 1)").run(username, name, hashPassword(password)).lastInsertRowid);
      await createSession(id);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "login" || body.action === "admin-login" || body.action === "operator-login") {
      assertSessionSecret();
      const username = String(body.username ?? "").trim();
      const password = String(body.password ?? "");
      if (username.length > 32 || password.length > 200) {
        return NextResponse.json({ error: "Username or password was not recognised." }, { status: 401 });
      }
      const user = db.prepare("SELECT id, password_hash, role FROM users WHERE username = ?").get(username) as { id: number; password_hash: string; role: string } | undefined;
      const roleMatches = body.action === "admin-login" ? user?.role === "admin" : body.action === "operator-login" ? user?.role === "operator" : true;
      if (!user || !roleMatches || !verifyPassword(password, user.password_hash)) {
        return NextResponse.json({ error: "Username or password was not recognised." }, { status: 401 });
      }
      await createSession(user.id);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown authentication action." }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "You do not have permission to do that." }, { status: 403 });
    }
    if (error instanceof Error && error.message.startsWith("EOS_SESSION_SECRET")) {
      console.error(error.message);
      return NextResponse.json({ error: "Server setup is incomplete. Configure EOS_SESSION_SECRET and restart." }, { status: 503 });
    }
    if (error instanceof Error && error.message.startsWith("Invalid")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Authentication request failed:", error);
    return NextResponse.json({ error: "Could not complete the authentication request." }, { status: 500 });
  }
}

function validText(value: unknown, min: number, max: number, label: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) throw new Error(`Invalid ${label.toLowerCase()}: use ${min}–${max} characters.`);
  return text;
}

function validPassword(value: unknown): string {
  const password = typeof value === "string" ? value : "";
  if (password.length < 12 || password.length > 200) throw new Error("Invalid password: use 12–200 characters.");
  return password;
}
